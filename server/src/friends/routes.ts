import { Router, type Response } from "express";
import { z } from "zod";
import { query, queryOne } from "../db.js";
import { requireAuth, type AuthedRequest } from "../auth/middleware.js";
import { uuid } from "../lib/ids.js";
import { sendMail } from "../lib/email.js";
import { ensureFriendship } from "./service.js";
import { recomputeSharedCountsForUser } from "./sharedCount.js";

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

type FriendRequestRow = {
  token: string;
  inviter_id: string;
  inviter_name: string;
  inviter_email: string;
  inviter_avatar: string | null;
  invitee_email: string | null;
  invitee_id: string | null;
  status: string;
  expires_at: string;
  created_at: string;
};

function initials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join("");
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (char) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  })[char]!);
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

function requestToApi(row: FriendRequestRow) {
  return {
    token: row.token,
    inviterId: row.inviter_id,
    inviterName: row.inviter_name,
    inviterEmail: row.inviter_email,
    inviterAvatar: row.inviter_avatar || initials(row.inviter_name) || "VT",
    inviteeEmail: row.invitee_email ?? "",
    createdAt: row.created_at,
    expiresAt: row.expires_at,
  };
}

const FRIENDS_SELECT = `
  SELECT u.id, u.name, u.email, u.avatar, f.note, f.shared_count
  FROM friendships f
  JOIN users u ON u.id = f.friend_id
`;

function appOrigin(requestOrigin?: string) {
  return (requestOrigin || process.env.PUBLIC_APP_URL || process.env.FRONTEND_URL || "http://localhost:3000").replace(/\/$/, "");
}

async function userIdentity(userId: string) {
  return queryOne<{ id: string; email: string; name: string; avatar: string | null; language: string | null }>(
    `SELECT id::text, email, name, avatar, profile_json ->> 'language' AS language
     FROM users WHERE id = $1`,
    [userId],
  );
}

async function insertNotification(input: {
  id: string;
  userId: string;
  title: string;
  message: string;
  actionUrl: string;
}) {
  await query(
    `INSERT INTO user_notifications (id, user_id, type, title, message, action_url)
     VALUES ($1, $2, 'group', $3, $4, $5)
     ON CONFLICT (id) DO UPDATE
       SET title = EXCLUDED.title,
           message = EXCLUDED.message,
           action_url = EXCLUDED.action_url,
           read_at = NULL,
           created_at = now()`,
    [input.id, input.userId, input.title, input.message, input.actionUrl],
  );
}

function friendRequestCopy(language: string | null | undefined, inviterName: string) {
  switch ((language || "ru").split("-")[0]) {
    case "be":
      return {
        title: "Новая заяўка ў сябры",
        message: `${inviterName} хоча дадаць вас у сябры.`,
      };
    case "en":
      return {
        title: "New friend request",
        message: `${inviterName} wants to add you as a friend.`,
      };
    case "zh":
      return {
        title: "新的好友请求",
        message: `${inviterName} 想添加你为好友。`,
      };
    default:
      return {
        title: "Новая заявка в друзья",
        message: `${inviterName} хочет добавить вас в друзья.`,
      };
  }
}

function friendAcceptedCopy(language: string | null | undefined, friendName: string) {
  switch ((language || "ru").split("-")[0]) {
    case "be":
      return { title: "Заяўка прынята", message: `${friendName} прыняў вашу заяўку ў сябры.` };
    case "en":
      return { title: "Friend request accepted", message: `${friendName} accepted your friend request.` };
    case "zh":
      return { title: "好友请求已接受", message: `${friendName} 已接受你的好友请求。` };
    default:
      return { title: "Заявка принята", message: `${friendName} принял вашу заявку в друзья.` };
  }
}

async function sendFriendRequestEmail(input: {
  to: string;
  inviterName: string;
  requestUrl: string;
}) {
  const subject = `BELTRIP — заявка в друзья от ${input.inviterName}`;
  const text = `${input.inviterName} хочет добавить вас в друзья на BELTRIP.\n\nОткройте раздел «Друзья», чтобы принять или отклонить заявку: ${input.requestUrl}`;
  const safeName = escapeHtml(input.inviterName);
  const safeUrl = escapeHtml(input.requestUrl);
  const html = `
    <div style="font-family:Inter,Arial,sans-serif;color:#22313f;line-height:1.6">
      <h2>BELTRIP</h2>
      <p><strong>${safeName}</strong> хочет добавить вас в друзья.</p>
      <p><a href="${safeUrl}">Открыть заявку</a></p>
    </div>`;
  return sendMail({ to: input.to, subject, text, html });
}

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
  email: z.string().trim().email(),
});

async function createAddressedFriendRequest(req: AuthedRequest, res: Response) {
  const parsed = addFriendSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Invalid payload" });

  const inviter = await userIdentity(req.user!.sub);
  if (!inviter) return res.status(404).json({ error: "User not found" });

  const email = parsed.data.email.trim().toLowerCase();
  if (inviter.email.toLowerCase() === email) {
    return res.status(400).json({ error: "Cannot add yourself" });
  }

  const invitee = await queryOne<{ id: string; email: string; name: string; avatar: string | null; language: string | null }>(
    `SELECT id::text, email, name, avatar, profile_json ->> 'language' AS language
     FROM users WHERE lower(email) = lower($1)`,
    [email],
  );

  if (!invitee) {
    return res.status(404).json({
      error: "No registered user found with this email",
      code: "FRIEND_USER_NOT_FOUND",
    });
  }

  {
    const friendship = await queryOne<{ ok: number }>(
      "SELECT 1 AS ok FROM friendships WHERE user_id = $1 AND friend_id = $2",
      [req.user!.sub, invitee.id],
    );
    if (friendship) {
      return res.status(409).json({ error: "Already friends", code: "ALREADY_FRIENDS" });
    }
  }

  await query(
    `UPDATE friend_invites
     SET status = 'expired', responded_at = COALESCE(responded_at, now())
     WHERE inviter_id = $1 AND invitee_email IS NOT NULL
       AND lower(invitee_email) = lower($2)
       AND status = 'pending' AND expires_at <= now()`,
    [req.user!.sub, email],
  );

  let request = await queryOne<FriendRequestRow>(
    `SELECT fi.token, fi.inviter_id::text, u.name AS inviter_name, u.email AS inviter_email,
            u.avatar AS inviter_avatar, fi.invitee_email, fi.invitee_id::text,
            fi.status, fi.expires_at, fi.created_at
     FROM friend_invites fi
     JOIN users u ON u.id = fi.inviter_id
     WHERE fi.inviter_id = $1 AND lower(fi.invitee_email) = lower($2)
       AND fi.status = 'pending' AND fi.expires_at > now()
     ORDER BY fi.created_at DESC
     LIMIT 1`,
    [req.user!.sub, email],
  );

  if (!request) {
    const token = uuid();
    request = await queryOne<FriendRequestRow>(
      `WITH inserted AS (
         INSERT INTO friend_invites (
           token, inviter_id, inviter_email, inviter_name, inviter_avatar,
           invitee_email, invitee_id, expires_at
         ) VALUES ($1, $2, $3, $4, $5, $6, $7, now() + interval '30 days')
         RETURNING token, inviter_id, invitee_email, invitee_id, status, expires_at, created_at
       )
       SELECT i.token, i.inviter_id::text, $4::text AS inviter_name, $3::text AS inviter_email,
              $5::text AS inviter_avatar, i.invitee_email, i.invitee_id::text,
              i.status, i.expires_at, i.created_at
       FROM inserted i`,
      [token, req.user!.sub, inviter.email, inviter.name, inviter.avatar, email, invitee.id],
    );
  }

  if (!request) return res.status(500).json({ error: "Could not create friend request" });

  const requestUrl = `${appOrigin(req.get("origin") || undefined)}/dashboard/friends?request=${encodeURIComponent(request.token)}`;
  const copy = friendRequestCopy(invitee.language, inviter.name);
  await insertNotification({
    id: `friend-request:${request.token}`,
    userId: invitee.id,
    title: copy.title,
    message: copy.message,
    actionUrl: "/dashboard/friends",
  });

  let emailDelivered = false;
  try {
    emailDelivered = await sendFriendRequestEmail({
      to: email,
      inviterName: inviter.name,
      requestUrl,
    });
  } catch (error) {
    console.warn("[friends] request email delivery failed", error);
  }

  return res.status(202).json({
    ...requestToApi(request),
    recipient: { id: invitee.id, name: invitee.name, email: invitee.email, avatar: invitee.avatar || initials(invitee.name) || "VT" },
    emailDelivered,
  });
}

// Compatibility URL used by older clients. It now creates a request instead of
// silently creating a friendship.
friendsRouter.post("/", createAddressedFriendRequest);
friendsRouter.post("/requests", createAddressedFriendRequest);

friendsRouter.get("/requests", async (req: AuthedRequest, res) => {
  const me = await userIdentity(req.user!.sub);
  if (!me) return res.status(404).json({ error: "User not found" });

  await query(
    `UPDATE friend_invites
     SET status = 'expired', responded_at = COALESCE(responded_at, now())
     WHERE status = 'pending' AND expires_at <= now()
       AND (invitee_id = $1 OR lower(invitee_email) = lower($2))`,
    [req.user!.sub, me.email],
  );

  const rows = await query<FriendRequestRow>(
    `SELECT fi.token, fi.inviter_id::text, u.name AS inviter_name, u.email AS inviter_email,
            u.avatar AS inviter_avatar, fi.invitee_email, fi.invitee_id::text,
            fi.status, fi.expires_at, fi.created_at
     FROM friend_invites fi
     JOIN users u ON u.id = fi.inviter_id
     WHERE fi.status = 'pending' AND fi.expires_at > now()
       AND fi.invitee_email IS NOT NULL
       AND (fi.invitee_id = $1 OR lower(fi.invitee_email) = lower($2))
     ORDER BY fi.created_at DESC`,
    [req.user!.sub, me.email],
  );

  res.json(rows.map(requestToApi));
});

async function loadAddressedRequest(token: string) {
  return queryOne<FriendRequestRow>(
    `SELECT fi.token, fi.inviter_id::text, u.name AS inviter_name, u.email AS inviter_email,
            u.avatar AS inviter_avatar, fi.invitee_email, fi.invitee_id::text,
            fi.status, fi.expires_at, fi.created_at
     FROM friend_invites fi
     JOIN users u ON u.id = fi.inviter_id
     WHERE fi.token = $1 AND fi.invitee_email IS NOT NULL`,
    [token],
  );
}

type AddressedRecipientCheck =
  | { error: string; status: 403 | 404 | 409 }
  | { request: FriendRequestRow; me: NonNullable<Awaited<ReturnType<typeof userIdentity>>> };

async function assertAddressedRecipient(
  req: AuthedRequest,
  token: string,
): Promise<AddressedRecipientCheck> {
  const [request, me] = await Promise.all([loadAddressedRequest(token), userIdentity(req.user!.sub)]);
  if (!request || !me) return { error: "Friend request not found", status: 404 };
  if (request.status !== "pending" || new Date(request.expires_at).getTime() <= Date.now()) {
    return { error: "Friend request is invalid or expired", status: 409 };
  }
  const idMatches = !request.invitee_id || request.invitee_id === req.user!.sub;
  const emailMatches = !request.invitee_email || request.invitee_email.toLowerCase() === me.email.toLowerCase();
  if (!idMatches || !emailMatches) return { error: "Friend request is addressed to another user", status: 403 };
  return { request, me };
}

friendsRouter.post("/requests/:token/accept", async (req: AuthedRequest, res) => {
  const checked = await assertAddressedRecipient(req, req.params.token!);
  if ("error" in checked) return res.status(checked.status).json({ error: checked.error });
  const { request, me } = checked;
  if (request.inviter_id === req.user!.sub) return res.status(400).json({ error: "Cannot accept your own request" });

  await ensureFriendship(req.user!.sub, request.inviter_id, "Travel buddy");
  await query(
    `UPDATE friend_invites
     SET status = 'accepted', accepted_by = $1, accepted_at = now(), responded_at = now()
     WHERE token = $2 AND status = 'pending'`,
    [req.user!.sub, request.token],
  );

  await query(
    `UPDATE user_notifications SET read_at = COALESCE(read_at, now())
     WHERE id = $1 AND user_id = $2`,
    [`friend-request:${request.token}`, req.user!.sub],
  );

  const row = await queryOne<FriendRow>(
    `${FRIENDS_SELECT}
     WHERE f.user_id = $1 AND f.friend_id = $2`,
    [req.user!.sub, request.inviter_id],
  );
  const inviter = await userIdentity(request.inviter_id);
  if (inviter) {
    const copy = friendAcceptedCopy(inviter.language, me.name);
    await insertNotification({
      id: `friend-request-accepted:${request.token}`,
      userId: inviter.id,
      title: copy.title,
      message: copy.message,
      actionUrl: "/dashboard/friends",
    });
  }

  return res.json({ friend: row ? friendToApi(row) : null });
});

friendsRouter.post("/requests/:token/decline", async (req: AuthedRequest, res) => {
  const checked = await assertAddressedRecipient(req, req.params.token!);
  if ("error" in checked) return res.status(checked.status).json({ error: checked.error });
  await query(
    `UPDATE friend_invites
     SET status = 'declined', responded_at = now()
     WHERE token = $1 AND status = 'pending'`,
    [checked.request.token],
  );
  await query(
    `UPDATE user_notifications SET read_at = COALESCE(read_at, now())
     WHERE id = $1 AND user_id = $2`,
    [`friend-request:${checked.request.token}`, req.user!.sub],
  );
  return res.status(204).end();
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
  const result = await query(
    "DELETE FROM friendships WHERE (user_id = $1 AND friend_id = $2) OR (user_id = $2 AND friend_id = $1)",
    [req.user!.sub, req.params.friendId]
  );
  if ((result as unknown as { rowCount: number }).rowCount === 0) {
    return res.status(404).json({ error: "Friend not found" });
  }
  void Promise.all([
    recomputeSharedCountsForUser(req.user!.sub),
    recomputeSharedCountsForUser(req.params.friendId!),
  ]).catch((error) => console.warn("[friends] mutual-friend count refresh after delete failed:", error));
  res.status(204).end();
});

const inviteSchema = z.object({
  origin: z.string().optional(),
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
       AND invitee_email IS NULL
     ORDER BY created_at DESC
     LIMIT 20`,
    [req.user!.sub]
  );

  const origin = appOrigin();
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

  const user = await userIdentity(req.user!.sub);
  if (!user) return res.status(404).json({ error: "User not found" });

  const token = uuid();
  const inviterName = user.name;
  const inviterEmail = user.email;
  const inviterAvatar = user.avatar || initials(inviterName) || "VT";
  await query(
    `INSERT INTO friend_invites (token, inviter_id, inviter_email, inviter_name, inviter_avatar, expires_at)
     VALUES ($1, $2, $3, $4, $5, now() + interval '30 days')`,
    [token, req.user!.sub, inviterEmail, inviterName, inviterAvatar]
  );

  const origin = appOrigin(parsed.data.origin);
  res.status(201).json({
    token,
    inviterName,
    inviterEmail,
    inviterAvatar,
    createdAt: new Date().toISOString(),
    url: `${origin}/dashboard/friends?invite=${encodeURIComponent(token)}`,
  });
});

friendsRouter.get("/invites/:token", async (req: AuthedRequest, res) => {
  const invite = await queryOne<{
    token: string;
    inviter_id: string;
    inviter_name: string;
    inviter_email: string;
    inviter_avatar: string | null;
    invitee_email: string | null;
    status: string;
    expires_at: string;
    created_at: string;
  }>(
    `SELECT fi.token, fi.inviter_id::text, u.name AS inviter_name, u.email AS inviter_email,
            u.avatar AS inviter_avatar, fi.invitee_email, fi.status, fi.expires_at, fi.created_at
     FROM friend_invites fi
     JOIN users u ON u.id = fi.inviter_id
     WHERE fi.token = $1`,
    [req.params.token],
  );

  if (!invite || invite.invitee_email || invite.status !== "pending" || new Date(invite.expires_at).getTime() <= Date.now()) {
    return res.status(404).json({ error: "Invite link is invalid or expired." });
  }
  if (invite.inviter_id === req.user!.sub) {
    return res.status(400).json({ error: "Cannot accept your own invite." });
  }

  return res.json({
    token: invite.token,
    inviterId: invite.inviter_id,
    inviterName: invite.inviter_name,
    inviterEmail: invite.inviter_email,
    inviterAvatar: invite.inviter_avatar || initials(invite.inviter_name) || "VT",
    inviteeEmail: "",
    createdAt: invite.created_at,
    expiresAt: invite.expires_at,
  });
});

friendsRouter.post("/invites/:token/decline", async (req: AuthedRequest, res) => {
  const invite = await queryOne<{ inviter_id: string; invitee_email: string | null; status: string; expires_at: string }>(
    `SELECT inviter_id::text, invitee_email, status, expires_at
     FROM friend_invites WHERE token = $1`,
    [req.params.token],
  );
  if (!invite || invite.invitee_email || invite.status !== "pending" || new Date(invite.expires_at).getTime() <= Date.now()) {
    return res.status(404).json({ error: "Invite link is invalid or expired." });
  }
  if (invite.inviter_id === req.user!.sub) {
    return res.status(400).json({ error: "Cannot decline your own invite." });
  }
  await query(
    `UPDATE friend_invites SET status = 'declined', responded_at = now()
     WHERE token = $1 AND status = 'pending' AND invitee_email IS NULL`,
    [req.params.token],
  );
  return res.status(204).end();
});

friendsRouter.post("/invites/:token/accept", async (req: AuthedRequest, res) => {
  const invite = await queryOne<{
    token: string;
    inviter_id: string;
    inviter_name: string;
    inviter_email: string;
    inviter_avatar: string | null;
    invitee_email: string | null;
    status: string;
    expires_at: string;
  }>(
    `SELECT token, inviter_id::text, inviter_name, inviter_email, inviter_avatar,
            invitee_email, status, expires_at
     FROM friend_invites WHERE token = $1`,
    [req.params.token]
  );

  if (!invite || invite.status !== "pending" || new Date(invite.expires_at).getTime() < Date.now()) {
    return res.status(404).json({ error: "Invite link is invalid or expired." });
  }
  if (invite.invitee_email) {
    return res.status(409).json({ error: "This is an addressed friend request. Accept it from the Friends page." });
  }
  if (invite.inviter_id === req.user!.sub) {
    return res.status(400).json({ error: "Cannot accept your own invite." });
  }

  await ensureFriendship(req.user!.sub, invite.inviter_id, "Travel buddy");
  await query(
    "UPDATE friend_invites SET status = 'accepted', accepted_by = $1, accepted_at = now(), responded_at = now() WHERE token = $2",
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
          note: "Travel buddy",
          shared: 0,
          avatar: invite.inviter_avatar || initials(invite.inviter_name) || "VT",
          inviteToken: invite.token,
        },
  });
});
