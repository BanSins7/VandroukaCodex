import { Router, Response } from "express";
import { body, param } from "express-validator";
import { v4 as uuidv4 } from "uuid";
import { query, queryOne } from "../db/pool";
import { requireAuth, AuthRequest } from "../middleware/auth";
import { validate } from "../middleware/validate";
import { sendTripInviteEmail } from "../lib/email";

const router = Router();
router.use(requireAuth);

// ── Helpers ───────────────────────────────────────────────────────────────────

async function getTripWithAccess(
  tripId: string,
  userId: string
): Promise<{ id: string; owner_id: string; name: string } | null> {
  return queryOne(
    `SELECT t.id, t.owner_id, t.name
     FROM trips t
     LEFT JOIN trip_members tm ON tm.trip_id = t.id AND tm.user_id = $2
     WHERE t.id = $1 AND (t.owner_id = $2 OR tm.user_id IS NOT NULL)`,
    [tripId, userId]
  );
}

// ── GET /trips ────────────────────────────────────────────────────────────────
router.get("/", async (req: AuthRequest, res: Response) => {
  const trips = await query(
    `SELECT t.*,
       json_agg(DISTINCT jsonb_build_object(
         'id', u.id, 'name', u.name, 'email', u.email,
         'avatar', u.avatar, 'role', tm.role, 'joinedAt', tm.joined_at
       )) FILTER (WHERE u.id IS NOT NULL) AS members,
       json_agg(DISTINCT jsonb_build_object(
         'email', ti.email, 'status', ti.status, 'sentAt', ti.sent_at
       )) FILTER (WHERE ti.id IS NOT NULL) AS pending_invites
     FROM trips t
     LEFT JOIN LATERAL (
       SELECT DISTINCT ON (user_id)
         user_id, role, joined_at
       FROM (
         SELECT user_id, role, joined_at, 0 AS prio FROM trip_members WHERE trip_id = t.id
         UNION ALL
         SELECT t.owner_id, 'organizer'::text, t.created_at, 1
       ) _m
       ORDER BY user_id, prio
     ) tm ON true
     LEFT JOIN users u ON u.id = tm.user_id
     LEFT JOIN trip_invites ti ON ti.trip_id = t.id AND ti.status = 'pending'
     WHERE t.owner_id = $1
        OR t.id IN (SELECT trip_id FROM trip_members WHERE user_id = $1)
     GROUP BY t.id
     ORDER BY t.updated_at DESC`,
    [req.user!.sub]
  );
  res.json(trips);
});

// ── POST /trips ───────────────────────────────────────────────────────────────
router.post(
  "/",
  [body("name").trim().isLength({ min: 1 })],
  validate,
  async (req: AuthRequest, res: Response) => {
    const { name, description = "" } = req.body;
    const [trip] = await query(
      `INSERT INTO trips (owner_id, name, description)
       VALUES ($1, $2, $3)
       RETURNING *`,
      [req.user!.sub, name, description]
    );
    res.status(201).json({ ...trip, members: [], pendingInvites: [] });
  }
);

// ── GET /trips/:id ────────────────────────────────────────────────────────────
router.get("/:id", param("id").isUUID(), validate, async (req: AuthRequest, res: Response) => {
  const trip = await getTripWithAccess(req.params.id, req.user!.sub);
  if (!trip) {
    res.status(404).json({ error: "Trip not found" });
    return;
  }

  const [full] = await query(
    `SELECT t.*,
       json_agg(DISTINCT jsonb_build_object(
         'id', u.id, 'name', u.name, 'email', u.email,
         'avatar', u.avatar, 'role', tm.role, 'joinedAt', tm.joined_at
       )) FILTER (WHERE u.id IS NOT NULL) AS members,
       json_agg(DISTINCT jsonb_build_object(
         'email', ti.email, 'status', ti.status, 'sentAt', ti.sent_at
       )) FILTER (WHERE ti.id IS NOT NULL) AS pending_invites
     FROM trips t
     LEFT JOIN LATERAL (
       SELECT DISTINCT ON (user_id)
         user_id, role, joined_at
       FROM (
         SELECT user_id, role, joined_at, 0 AS prio FROM trip_members WHERE trip_id = t.id
         UNION ALL
         SELECT t.owner_id, 'organizer'::text, t.created_at, 1
       ) _m
       ORDER BY user_id, prio
     ) tm ON true
     LEFT JOIN users u ON u.id = tm.user_id
     LEFT JOIN trip_invites ti ON ti.trip_id = t.id AND ti.status = 'pending'
     WHERE t.id = $1
     GROUP BY t.id`,
    [req.params.id]
  );
  res.json(full);
});

// ── PATCH /trips/:id ──────────────────────────────────────────────────────────
router.patch(
  "/:id",
  [param("id").isUUID()],
  validate,
  async (req: AuthRequest, res: Response) => {
    const trip = await getTripWithAccess(req.params.id, req.user!.sub);
    if (!trip) {
      res.status(404).json({ error: "Trip not found" });
      return;
    }

    const isOwner = trip.owner_id === req.user!.sub;
    const { name, description, startDate, endDate, route, totalBudget, note } = req.body;

    // Only the owner can change trip name/description/dates/budget.
    // Any member can update the shared route (memberSelections live inside route).
    if ((name !== undefined || description !== undefined || startDate !== undefined || endDate !== undefined || totalBudget !== undefined || note !== undefined) && !isOwner) {
      res.status(403).json({ error: "Only the trip owner can modify trip details" });
      return;
    }

    const [updated] = await query(
      `UPDATE trips SET
         name         = COALESCE($1, name),
         description  = COALESCE($2, description),
         start_date   = COALESCE($3, start_date),
         end_date     = COALESCE($4, end_date),
         route        = COALESCE($5, route),
         total_budget = COALESCE($6, total_budget),
         note         = COALESCE($7, note),
         updated_at   = NOW()
       WHERE id = $8
       RETURNING *`,
      [name, description, startDate, endDate, route ? JSON.stringify(route) : null, totalBudget, note, req.params.id]
    );

    // Broadcast route update to all other members so their maps/planners refresh
    if (route !== undefined) {
      const broadcastRouteUpdated = req.app.locals.broadcastRouteUpdated as
        | ((tripId: string, senderUserId?: string) => void)
        | undefined;
      broadcastRouteUpdated?.(req.params.id, req.user!.sub);
    }

    res.json(updated);
  }
);

// ── DELETE /trips/:id ─────────────────────────────────────────────────────────
router.delete("/:id", param("id").isUUID(), validate, async (req: AuthRequest, res: Response) => {
  const trip = await queryOne(
    "SELECT id FROM trips WHERE id = $1 AND owner_id = $2",
    [req.params.id, req.user!.sub]
  );
  if (!trip) {
    res.status(403).json({ error: "Forbidden" });
    return;
  }
  await query("DELETE FROM trips WHERE id = $1", [req.params.id]);
  res.json({ ok: true });
});

// ── POST /trips/:id/invite ────────────────────────────────────────────────────
router.post(
  "/:id/invite",
  [param("id").isUUID(), body("emails").isArray({ min: 1 })],
  validate,
  async (req: AuthRequest, res: Response) => {
    const trip = await queryOne<{ id: string; name: string; owner_id: string }>(
      "SELECT id, name, owner_id FROM trips WHERE id = $1 AND owner_id = $2",
      [req.params.id, req.user!.sub]
    );
    if (!trip) {
      res.status(403).json({ error: "Only trip owner can invite" });
      return;
    }

    const inviter = await queryOne<{ name: string }>(
      "SELECT name FROM users WHERE id = $1",
      [req.user!.sub]
    );

    const results: Array<{ email: string; status: string }> = [];

    for (const email of req.body.emails as string[]) {
      const token = uuidv4();
      try {
        await query(
          `INSERT INTO trip_invites (trip_id, email, token)
           VALUES ($1, $2, $3)
           ON CONFLICT (trip_id, email) DO UPDATE SET token = $3, status = 'pending', sent_at = NOW()`,
          [trip.id, email.toLowerCase(), token]
        );
        await sendTripInviteEmail(email, inviter?.name ?? "Организатор", trip.name, token);
        results.push({ email, status: "sent" });
      } catch (err) {
        console.error(`[invite] Failed for ${email}:`, err);
        results.push({ email, status: "failed" });
      }
    }

    res.json({ results });
  }
);

// ── POST /trips/join ──────────────────────────────────────────────────────────
router.post("/join", [body("token").notEmpty()], validate, async (req: AuthRequest, res: Response) => {
  const invite = await queryOne<{
    id: string; trip_id: string; email: string; expires_at: Date;
  }>(
    "SELECT id, trip_id, email, expires_at FROM trip_invites WHERE token = $1 AND status = 'pending'",
    [req.body.token]
  );

  if (!invite || new Date() > invite.expires_at) {
    res.status(400).json({ error: "Приглашение недействительно или истекло" });
    return;
  }

  // Добавляем участника
  await query(
    `INSERT INTO trip_members (trip_id, user_id, role)
     VALUES ($1, $2, 'member')
     ON CONFLICT (trip_id, user_id) DO NOTHING`,
    [invite.trip_id, req.user!.sub]
  );

  // Помечаем приглашение как принятое
  await query(
    "UPDATE trip_invites SET status = 'accepted' WHERE id = $1",
    [invite.id]
  );

  // Notify all existing group members about the new participant in real-time
  const newUser = await queryOne<{ name: string }>(
    "SELECT name FROM users WHERE id = $1",
    [req.user!.sub]
  );
  const broadcastMemberJoined = req.app.locals.broadcastMemberJoined as
    | ((tripId: string, userId: string, userName: string) => void)
    | undefined;
  broadcastMemberJoined?.(invite.trip_id, req.user!.sub, newUser?.name ?? "Участник");

  res.json({ ok: true, tripId: invite.trip_id });
});

// ── POST /trips/join-by-trip ─────────────────────────────────────────────────
router.post(
  "/join-by-trip",
  [body("tripId").isUUID()],
  validate,
  async (req: AuthRequest, res: Response) => {
    const { tripId } = req.body as { tripId: string };
    const trip = await queryOne<{ id: string; owner_id: string }>(
      "SELECT id, owner_id FROM trips WHERE id = $1",
      [tripId]
    );
    if (!trip) {
      res.status(404).json({ error: "Поездка не найдена" });
      return;
    }
    const userId = req.user!.sub;
    if (trip.owner_id === userId) {
      res.json({ ok: true, tripId: trip.id, alreadyMember: true });
      return;
    }
    const existing = await queryOne<{ id: string }>(
      "SELECT id FROM trip_members WHERE trip_id = $1 AND user_id = $2",
      [tripId, userId]
    );
    if (existing) {
      res.json({ ok: true, tripId: trip.id, alreadyMember: true });
      return;
    }
    await query(
      `INSERT INTO trip_members (trip_id, user_id, role)
       VALUES ($1, $2, 'member')`,
      [tripId, userId]
    );
    const newUser = await queryOne<{ name: string }>(
      "SELECT name FROM users WHERE id = $1",
      [userId]
    );
    const broadcastMemberJoined = req.app.locals.broadcastMemberJoined as
      | ((tripId: string, userId: string, userName: string) => void)
      | undefined;
    broadcastMemberJoined?.(tripId, userId, newUser?.name ?? "Участник");
    res.json({ ok: true, tripId: trip.id, alreadyMember: false });
  }
);

// ── DELETE /trips/:id/members/:memberId ───────────────────────────────────────
router.delete(
  "/:id/members/:memberId",
  [param("id").isUUID(), param("memberId").isUUID()],
  validate,
  async (req: AuthRequest, res: Response) => {
    const trip = await queryOne(
      "SELECT id FROM trips WHERE id = $1 AND owner_id = $2",
      [req.params.id, req.user!.sub]
    );
    if (!trip) {
      res.status(403).json({ error: "Only trip owner can remove members" });
      return;
    }
    await query(
      "DELETE FROM trip_members WHERE trip_id = $1 AND user_id = $2",
      [req.params.id, req.params.memberId]
    );

    // Notify all group members (including the removed one) about the change
    const broadcastMemberRemoved = req.app.locals.broadcastMemberRemoved as
      | ((tripId: string, memberId: string) => void)
      | undefined;
    broadcastMemberRemoved?.(req.params.id, req.params.memberId);

    res.json({ ok: true });
  }
);

// ── POST /trips/:id/invites/:email/decline ────────────────────────────────────
// Called by the invitee (not the owner) to decline a pending invite.
router.post(
  "/:id/invites/:email/decline",
  [param("id").isUUID()],
  validate,
  async (req: AuthRequest, res: Response) => {
    // Fetch the current user's email to verify ownership of the invite
    const currentUser = await queryOne<{ email: string }>(
      "SELECT email FROM users WHERE id = $1",
      [req.user!.sub]
    );
    const inviteeEmail = decodeURIComponent(req.params.email).toLowerCase();
    if (!currentUser || currentUser.email.toLowerCase() !== inviteeEmail) {
      res.status(403).json({ error: "Forbidden" });
      return;
    }
    const invite = await queryOne<{ id: string }>(
      "SELECT id FROM trip_invites WHERE trip_id = $1 AND email = $2 AND status = 'pending'",
      [req.params.id, inviteeEmail]
    );
    if (!invite) {
      res.status(404).json({ error: "Invite not found" });
      return;
    }
    await query(
      "UPDATE trip_invites SET status = 'declined' WHERE id = $1",
      [invite.id]
    );
    res.json({ ok: true });
  }
);

// ── PATCH /trips/:id/route/selections ────────────────────────────────────────
// Any member can atomically toggle their own activity selection inside route.memberSelections.
// Uses JSON merge so concurrent updates from different users don't overwrite each other.
router.patch(
  "/:id/route/selections",
  [
    param("id").isUUID(),
    body("activityId").isString().notEmpty(),
    body("selected").isBoolean(),
  ],
  validate,
  async (req: AuthRequest, res: Response) => {
    const trip = await getTripWithAccess(req.params.id, req.user!.sub);
    if (!trip) {
      res.status(404).json({ error: "Trip not found" });
      return;
    }

    const { activityId, selected } = req.body as { activityId: string; selected: boolean };
    const userId = req.user!.sub;

    // Atomically update only this user's slice inside memberSelections
    const [updated] = await query(
      `UPDATE trips
         SET route = jsonb_set(
               COALESCE(route, '{}'::jsonb),
               '{memberSelections}',
               COALESCE(route->'memberSelections', '{}'::jsonb) ||
                 jsonb_build_object(
                   $2::text,
                   CASE
                     WHEN $3 THEN
                       (COALESCE(route->'memberSelections'->$2, '[]'::jsonb) ||
                        to_jsonb(ARRAY[$4::text])) - (
                          SELECT i FROM generate_subscripts(
                            (SELECT array_agg(x) FROM jsonb_array_elements_text(
                              COALESCE(route->'memberSelections'->$2, '[]'::jsonb)) x
                            WHERE x = $4
                          ), 1) i
                        )
                     ELSE
                       (SELECT jsonb_agg(x) FROM jsonb_array_elements_text(
                          COALESCE(route->'memberSelections'->$2, '[]'::jsonb)) x
                        WHERE x <> $4)
                   END
                 ),
               true
             ),
             updated_at = NOW()
         WHERE id = $1
         RETURNING route`,
      [req.params.id, userId, selected, activityId]
    );

    const broadcastRouteUpdated = req.app.locals.broadcastRouteUpdated as
      | ((tripId: string, senderUserId?: string) => void)
      | undefined;
    broadcastRouteUpdated?.(req.params.id, userId);

    res.json({ route: updated.route });
  }
);

// ── DELETE /trips/:id/invites/:email ──────────────────────────────────────────
router.delete(
  "/:id/invites/:email",
  [param("id").isUUID()],
  validate,
  async (req: AuthRequest, res: Response) => {
    const trip = await queryOne(
      "SELECT id FROM trips WHERE id = $1 AND owner_id = $2",
      [req.params.id, req.user!.sub]
    );
    if (!trip) {
      res.status(403).json({ error: "Forbidden" });
      return;
    }
    await query(
      "DELETE FROM trip_invites WHERE trip_id = $1 AND email = $2",
      [req.params.id, req.params.email]
    );
    res.json({ ok: true });
  }
);

export default router;
