import { Router } from "express";
import { z } from "zod";
import { query, queryOne } from "../db.js";
import { requireAuth, type AuthedRequest } from "../auth/middleware.js";
import { uuid } from "../lib/ids.js";

export const friendsRouter = Router();
friendsRouter.use(requireAuth);

type FriendRow = {
  id: string;
  name: string;
  email: string;
  avatar: string | null;
  note: string | null;
  shared_count: number | null;
};

function initials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join("");
}

function friendToApi(row: FriendRow) {
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    note: row.note || "Travel buddy",
    shared: Number(row.shared_count ?? 0),
    avatar: row.avatar || initials(row.name) || "VT",
  };
}

const FRIENDS_SELECT = `
  SELECT u.id, u.name, u.email, u.avatar, f.note,
         (
           SELECT COUNT(*)::int
           FROM (
             SELECT tm1.trip_id
             FROM trip_members tm1
             INNER JOIN trip_members tm2
               ON tm2.trip_id = tm1.trip_id AND tm2.user_id = f.friend_id
             WHERE tm1.user_id = f.user_id
             UNION
             SELECT t.id AS trip_id
             FROM trips t
             INNER JOIN trip_members tm ON tm.trip_id = t.id AND tm.user_id = f.friend_id
             WHERE t.owner_id = f.user_id
             UNION
             SELECT t.id AS trip_id
             FROM trips t
             INNER JOIN trip_members tm ON tm.trip_id = t.id AND tm.user_id = f.user_id
             WHERE t.owner_id = f.friend_id
           ) shared_trips
         ) AS shared_count
  FROM friendships f
  JOIN users u ON u.id = f.friend_id
`;

friendsRouter.get("/", async (req: AuthedRequest, res) => {
  const rows = await query<FriendRow>(
    `${FRIENDS_SELECT}
     WHERE f.user_id = $1
     ORDER BY f.created_at DESC`,
    [req.user!.sub]
  );
  res.json(rows.map(friendToApi));
});

const addFriendSchema = z.object({
  name: z.string().min(1).optional(),
  email: z.string().email(),
  note: z.string().optional(),
});

friendsRouter.post("/", async (req: AuthedRequest, res) => {
  const parsed = addFriendSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Invalid payload" });

  let friend = await queryOne<FriendRow>(
    "SELECT id, name, email, avatar, NULL::text AS note, 0::int AS shared_count FROM users WHERE lower(email) = lower($1)",
    [parsed.data.email]
  );

  if (!friend) {
    const id = uuid();
    const name = parsed.data.name?.trim() || parsed.data.email.split("@")[0];
    const avatar = `https://api.dicebear.com/7.x/avataaars/svg?seed=${encodeURIComponent(parsed.data.email)}`;
    await query(
      `INSERT INTO users (id, email, password_hash, name, avatar, is_verified, created_at, updated_at)
       VALUES ($1, $2, '', $3, $4, false, now(), now())`,
      [id, parsed.data.email, name, avatar]
    );
    friend = await queryOne<FriendRow>(
      "SELECT id, name, email, avatar, NULL::text AS note, 0::int AS shared_count FROM users WHERE id = $1",
      [id]
    );
  }

  if (!friend) return res.status(500).json({ error: "Could not create friend" });
  if (friend.id === req.user!.sub) return res.status(400).json({ error: "Cannot add yourself" });

  await query(
    `INSERT INTO friendships (user_id, friend_id, note)
     VALUES ($1, $2, $3)
     ON CONFLICT (user_id, friend_id) DO UPDATE SET note = EXCLUDED.note`,
    [req.user!.sub, friend.id, parsed.data.note ?? "Travel buddy"]
  );

  const enriched = await queryOne<FriendRow>(
    `${FRIENDS_SELECT}
     WHERE f.user_id = $1 AND f.friend_id = $2`,
    [req.user!.sub, friend.id]
  );

  res.status(201).json(friendToApi(enriched ?? { ...friend, note: parsed.data.note ?? "Travel buddy" }));
});

const patchFriendSchema = z.object({
  note: z.string().min(1),
});

friendsRouter.patch("/:friendId", async (req: AuthedRequest, res) => {
  const parsed = patchFriendSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Invalid payload" });

  const updated = await queryOne<{ friend_id: string }>(
    `UPDATE friendships SET note = $1
     WHERE user_id = $2 AND friend_id = $3
     RETURNING friend_id`,
    [parsed.data.note, req.user!.sub, req.params.friendId]
  );
  if (!updated) return res.status(404).json({ error: "Friend not found" });

  const row = await queryOne<FriendRow>(
    `${FRIENDS_SELECT}
     WHERE f.user_id = $1 AND f.friend_id = $2`,
    [req.user!.sub, req.params.friendId]
  );
  if (!row) return res.status(404).json({ error: "Friend not found" });
  res.json(friendToApi(row));
});

friendsRouter.delete("/:friendId", async (req: AuthedRequest, res) => {
  await query("DELETE FROM friendships WHERE user_id = $1 AND friend_id = $2", [
    req.user!.sub,
    req.params.friendId,
  ]);
  res.status(204).end();
});

const inviteSchema = z.object({
  origin: z.string().optional(),
  inviter: z
    .object({
      name: z.string().optional(),
      email: z.string().optional(),
      avatar: z.string().optional(),
    })
    .optional(),
});

friendsRouter.get("/invites", async (req: AuthedRequest, res) => {
  const rows = await query<{
    token: string;
    inviter_name: string;
    inviter_email: string;
    inviter_avatar: string | null;
    created_at: string;
    status: string;
  }>(
    `SELECT token, inviter_name, inviter_email, inviter_avatar, created_at, status
     FROM friend_invites
     WHERE inviter_id = $1 AND status = 'pending' AND expires_at > now()
     ORDER BY created_at DESC
     LIMIT 20`,
    [req.user!.sub]
  );

  const origin = (process.env.FRONTEND_URL || "http://localhost:3000").replace(/\/$/, "");
  res.json(
    rows.map((row) => ({
      token: row.token,
      inviterName: row.inviter_name,
      inviterEmail: row.inviter_email,
      inviterAvatar: row.inviter_avatar || initials(row.inviter_name) || "VT",
      createdAt: row.created_at,
      url: `${origin}/dashboard/friends?invite=${encodeURIComponent(row.token)}`,
    }))
  );
});

friendsRouter.post("/invites", async (req: AuthedRequest, res) => {
  const parsed = inviteSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Invalid payload" });

  const user = await queryOne<{ email: string; name: string; avatar: string | null }>(
    "SELECT email, name, avatar FROM users WHERE id = $1",
    [req.user!.sub]
  );
  if (!user) return res.status(404).json({ error: "User not found" });

  const token = uuid();
  const inviterName = parsed.data.inviter?.name?.trim() || user.name;
  const inviterEmail = parsed.data.inviter?.email?.trim() || user.email;
  const inviterAvatar = parsed.data.inviter?.avatar || user.avatar || initials(inviterName) || "VT";
  await query(
    `INSERT INTO friend_invites (token, inviter_id, inviter_email, inviter_name, inviter_avatar, expires_at)
     VALUES ($1, $2, $3, $4, $5, now() + interval '30 days')`,
    [token, req.user!.sub, inviterEmail, inviterName, inviterAvatar]
  );

  const origin = (parsed.data.origin || process.env.FRONTEND_URL || "http://localhost:3000").replace(
    /\/$/,
    ""
  );
  res.status(201).json({
    token,
    inviterName,
    inviterEmail,
    inviterAvatar,
    createdAt: new Date().toISOString(),
    url: `${origin}/dashboard/friends?invite=${encodeURIComponent(token)}`,
  });
});

friendsRouter.post("/invites/:token/accept", async (req: AuthedRequest, res) => {
  const invite = await queryOne<{
    token: string;
    inviter_id: string;
    inviter_name: string;
    inviter_email: string;
    inviter_avatar: string | null;
    status: string;
    expires_at: string;
  }>(
    "SELECT token, inviter_id, inviter_name, inviter_email, inviter_avatar, status, expires_at FROM friend_invites WHERE token = $1",
    [req.params.token]
  );

  if (!invite || invite.status !== "pending" || new Date(invite.expires_at).getTime() < Date.now()) {
    return res.status(404).json({ error: "Invite link is invalid or expired." });
  }
  if (invite.inviter_id === req.user!.sub) {
    return res.status(400).json({ error: "Cannot accept your own invite." });
  }

  await query(
    `INSERT INTO friendships (user_id, friend_id, note)
     VALUES ($1, $2, 'Added by invite link'), ($2, $1, 'Added by invite link')
     ON CONFLICT (user_id, friend_id) DO NOTHING`,
    [req.user!.sub, invite.inviter_id]
  );
  await query(
    "UPDATE friend_invites SET status = 'accepted', accepted_by = $1, accepted_at = now() WHERE token = $2",
    [req.user!.sub, invite.token]
  );

  const row = await queryOne<FriendRow>(
    `${FRIENDS_SELECT}
     WHERE f.user_id = $1 AND f.friend_id = $2`,
    [req.user!.sub, invite.inviter_id]
  );

  res.json({
    message: `${invite.inviter_name} added to friends.`,
    friend: row
      ? { ...friendToApi(row), inviteToken: invite.token }
      : {
          id: invite.inviter_id,
          name: invite.inviter_name,
          email: invite.inviter_email,
          note: "Added by invite link",
          shared: 0,
          avatar: invite.inviter_avatar || initials(invite.inviter_name) || "VT",
          inviteToken: invite.token,
        },
  });
});
