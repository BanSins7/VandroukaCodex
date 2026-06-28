import { Router, type Response } from "express";
import { z } from "zod";
import { query, queryOne, withTransaction } from "../../db.js";
import type { TripRow } from "../../db/types.js";
import { uuid } from "../../lib/ids.js";
import { requireAuth, type AuthedRequest } from "../../auth/middleware.js";
import { assertTripMember, tripPermissions } from "../access.js";
import { ensureMember, seedTripWorkspace, touchTrip } from "../onboarding.js";
import {
  tripInvites,
  tripInvitesByTripIds,
  tripLocationPreviewsByTripIds,
  tripMembers,
  tripMembersByTripIds,
  tripRolesByTripIds,
  tripToApi,
} from "../mapper.js";
import { hub } from "../../ws/hub.js";
import { ensureFriendship } from "../../friends/service.js";
import { chatRouter } from "./chat.js";
import { pollsRouter } from "./polls.js";
import { routeRouter } from "./route.js";
import { budgetRouter } from "./budget.js";
import { calendarRouter } from "./calendar.js";
import { bookingsRouter } from "./bookings.js";
import { notesRouter } from "./notes.js";
import { locationsRouter } from "./locations.js";
import { tasksRouter } from "./tasks.js";
import { membersRouter } from "./members.js";
import { creationRouter } from "./creation.js";
import { workspaceRouter } from "./workspace.js";
import {
  defaultTripCreationState,
  ensureTripCreationState,
} from "../creationState.js";

export const tripsRouter = Router();
tripsRouter.use(requireAuth);

const joinSchema = z.object({ token: z.string().min(1) });

// ── POST /trips/join ───────────────────────────────────────────────────────────
tripsRouter.post("/join", async (req: AuthedRequest, res) => {
  const parsed = joinSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Invalid payload" });

  const tripId = parsed.data.token.trim();
  const userId = req.user!.sub;

  const trip = await queryOne<TripRow>("SELECT * FROM trips WHERE id = $1", [tripId]);
  if (!trip) return res.status(404).json({ error: "Trip not found or invite expired" });

  const existing = await queryOne<{ ok: number }>(
    `SELECT 1 AS ok FROM trip_members WHERE trip_id = $1 AND user_id = $2`,
    [tripId, userId]
  );
  if (!existing && trip.owner_id !== userId) {
    await ensureFriendship(userId, trip.owner_id, "Added by trip invite");
    await ensureMember(tripId, userId, "member", "planning");
    hub.broadcast(tripId, { type: "member_joined", userId });
  }

  await query(
    `UPDATE trips SET workspace_mode = 'group', updated_at = now() WHERE id = $1`,
    [tripId]
  );

  const user = await queryOne<{ email: string }>("SELECT email FROM users WHERE id = $1", [userId]);
  if (user?.email) {
    await query(
      `UPDATE trip_invites SET status = 'accepted' WHERE trip_id = $1 AND email = $2`,
      [tripId, user.email]
    );
  }

  res.json({ ok: true, tripId });
});

const joinByTripSchema = z.object({ tripId: z.string().min(1) });

// ── POST /trips/join-by-trip (deploy-compatible open join) ───────────────────
tripsRouter.post("/join-by-trip", async (req: AuthedRequest, res) => {
  const parsed = joinByTripSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Invalid payload" });

  const { tripId } = parsed.data;
  const userId = req.user!.sub;
  const trip = await queryOne<TripRow>("SELECT * FROM trips WHERE id = $1", [tripId]);
  if (!trip) return res.status(404).json({ error: "Trip not found" });

  if (trip.owner_id === userId) {
    return res.json({ ok: true, tripId, alreadyMember: true });
  }

  const existing = await queryOne<{ ok: number }>(
    "SELECT 1 AS ok FROM trip_members WHERE trip_id = $1 AND user_id = $2",
    [tripId, userId]
  );
  if (existing) {
    return res.json({ ok: true, tripId, alreadyMember: true });
  }

  await ensureFriendship(userId, trip.owner_id, "Added by trip invite");
  await ensureMember(tripId, userId, "member", "planning");
  await query(
    "UPDATE trips SET workspace_mode = 'group', updated_at = now() WHERE id = $1",
    [tripId]
  );
  hub.broadcast(tripId, { type: "member_joined", userId });
  res.json({ ok: true, tripId, alreadyMember: false });
});

// ── GET /trips ─────────────────────────────────────────────────────────────────
tripsRouter.get("/", async (req: AuthedRequest, res) => {
  const userId = req.user!.sub;
  const rows = await query<TripRow>(
    `SELECT DISTINCT t.* FROM trips t
     LEFT JOIN trip_members tm ON tm.trip_id = t.id
     WHERE t.owner_id = $1 OR tm.user_id = $1
     ORDER BY t.updated_at DESC`,
    [userId]
  );
  const tripIds = rows.map((trip) => trip.id);
  const [locationPreviews, rolesByTrip, membersByTrip, invitesByTrip] = await Promise.all([
    tripLocationPreviewsByTripIds(tripIds),
    tripRolesByTripIds(tripIds, userId),
    tripMembersByTripIds(tripIds),
    tripInvitesByTripIds(tripIds),
  ]);

  const enriched = rows.map((t) => {
    const role = rolesByTrip.get(t.id) ?? "member";
    return {
      ...tripToApi(t, tripPermissions(t, userId, role)),
      members: membersByTrip.get(t.id) ?? [],
      pending_invites: invitesByTrip.get(t.id) ?? [],
      locationPreviews: locationPreviews.get(t.id) ?? [],
    };
  });
  res.json(enriched);
});

const createSchema = z.object({
  id: z.string().min(1).optional(),
  name: z.string().min(1),
  description: z.string().optional(),
});

// ── POST /trips ────────────────────────────────────────────────────────────────
tripsRouter.post("/", async (req: AuthedRequest, res) => {
  try {
    const parsed = createSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: "Invalid payload" });
    const { name, description = "" } = parsed.data;
    const userId = req.user!.sub;

    let id = parsed.data.id?.trim() || uuid();
    const taken = await queryOne<{ owner_id: string }>(
      "SELECT owner_id FROM trips WHERE id = $1",
      [id]
    );
    if (taken && taken.owner_id !== userId) id = uuid();

    if (taken && taken.owner_id === userId) {
      const trip = await queryOne<TripRow>("SELECT * FROM trips WHERE id = $1", [id]);
      if (!trip) return res.status(404).json({ error: "Trip not found" });
      const access = await assertTripMember(trip.id, userId);
      return res.json({
        ...tripToApi(trip, access ? tripPermissions(trip, userId, access.role) : undefined),
        members: await tripMembers(trip.id),
        pending_invites: await tripInvites(trip.id),
      });
    }

    await withTransaction(async (client) => {
      const creationState = defaultTripCreationState();
      await client.query(
        `INSERT INTO trips (id, owner_id, name, description, note, total_budget, created_at, updated_at, creation_state_json)
         VALUES ($1, $2, $3, $4, '', 0, now(), now(), $5::jsonb)`,
        [id, userId, name, description, JSON.stringify(creationState)]
      );
      await client.query(
        `INSERT INTO trip_members (trip_id, user_id, role, joined_at, status)
         VALUES ($1, $2, 'organizer', now(), 'ready')
         ON CONFLICT (trip_id, user_id) DO NOTHING`,
        [id, userId]
      );
      try {
        await seedTripWorkspace(client, id, userId, name);
      } catch (seedErr) {
        console.warn("[trips] workspace seed failed for", id, seedErr);
      }
    });

    const trip = await queryOne<TripRow>("SELECT * FROM trips WHERE id = $1", [id]);
    if (!trip) return res.status(500).json({ error: "Failed to create trip" });
    const access = await assertTripMember(trip.id, userId);
    res.json({
      ...tripToApi(trip, access ? tripPermissions(trip, userId, access.role) : undefined),
      members: await tripMembers(trip.id),
      pending_invites: [],
    });
  } catch (err) {
    console.error("[trips] POST / failed", err);
    const message = err instanceof Error ? err.message : "Failed to create trip";
    res.status(500).json({ error: message });
  }
});

// ── GET /trips/:id ─────────────────────────────────────────────────────────────
tripsRouter.get("/:tripId", async (req: AuthedRequest, res) => {
  const access = await assertTripMember(req.params.tripId!, req.user!.sub);
  if (!access) return res.status(404).json({ error: "Trip not found" });
  const { trip, role } = access;
  const creationState = await ensureTripCreationState(trip.id);
  res.json({
    ...tripToApi(trip, tripPermissions(trip, req.user!.sub, role)),
    creationState,
    members: await tripMembers(trip.id),
    pending_invites: await tripInvites(trip.id),
  });
});

const patchSchema = z.object({
  name: z.string().optional(),
  description: z.string().optional(),
  note: z.string().optional(),
  startDate: z.string().optional().nullable(),
  endDate: z.string().optional().nullable(),
  totalBudget: z.number().optional(),
  currency: z.string().optional(),
  workspaceMode: z.enum(["solo", "group"]).optional(),
  route: z.any().optional(),
});

// ── PATCH /trips/:id ───────────────────────────────────────────────────────────
tripsRouter.patch("/:tripId", async (req: AuthedRequest, res) => {
  const access = await assertTripMember(req.params.tripId!, req.user!.sub);
  if (!access) return res.status(404).json({ error: "Trip not found" });
  const parsed = patchSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Invalid payload" });
  const { name, description, note, startDate, endDate, totalBudget, currency, workspaceMode, route } =
    parsed.data;
  const trip = access.trip;

  await query(
    `UPDATE trips SET
      name = COALESCE($1, name),
      description = COALESCE($2, description),
      note = COALESCE($3, note),
      start_date = COALESCE($4, start_date),
      end_date = COALESCE($5, end_date),
      total_budget = COALESCE($6, total_budget),
      currency = COALESCE($7, currency),
      workspace_mode = COALESCE($8, workspace_mode),
      route_json = CASE WHEN $9::jsonb IS NULL THEN route_json ELSE $9::jsonb END,
      updated_at = now()
     WHERE id = $10`,
    [
      name ?? null,
      description ?? null,
      note ?? null,
      startDate ?? null,
      endDate ?? null,
      typeof totalBudget === "number" ? totalBudget : null,
      currency ?? null,
      workspaceMode ?? null,
      route !== undefined ? JSON.stringify(route) : null,
      trip.id,
    ]
  );

  const updated = await queryOne<TripRow>("SELECT * FROM trips WHERE id = $1", [trip.id]);
  if (!updated) return res.status(404).json({ error: "Trip not found" });
  if (route !== undefined) hub.broadcast(trip.id, { type: "route_updated" });
  res.json({
    ...tripToApi(updated, tripPermissions(updated, req.user!.sub, access.role)),
    members: await tripMembers(trip.id),
    pending_invites: await tripInvites(trip.id),
  });
});

// ── DELETE /trips/:id ──────────────────────────────────────────────────────────
tripsRouter.delete("/:tripId", async (req: AuthedRequest, res: Response) => {
  const access = await assertTripMember(req.params.tripId!, req.user!.sub);
  if (!access) return res.status(404).json({ error: "Trip not found" });
  if (access.trip.owner_id !== req.user!.sub) {
    return res.status(403).json({ error: "Only owner can delete" });
  }
  await query("DELETE FROM trips WHERE id = $1", [access.trip.id]);
  res.status(204).end();
});

// Aggregate workspace (single assertTripMember + parallel section loads)
tripsRouter.use("/:tripId/workspace", workspaceRouter);

// Section routers (mergeParams for :tripId)
tripsRouter.use("/:tripId/creation", creationRouter);
tripsRouter.use("/:tripId/messages", chatRouter);
tripsRouter.use("/:tripId/polls", pollsRouter);
tripsRouter.use("/:tripId/route", routeRouter);
tripsRouter.use("/:tripId/budget", budgetRouter);
tripsRouter.use("/:tripId/calendar", calendarRouter);
tripsRouter.use("/:tripId/bookings", bookingsRouter);
tripsRouter.use("/:tripId/notes", notesRouter);
tripsRouter.use("/:tripId/locations", locationsRouter);
tripsRouter.use("/:tripId/tasks", tasksRouter);
tripsRouter.use("/:tripId", membersRouter);

// Legacy route selections endpoint
const selectionSchema = z.object({
  activityId: z.string(),
  selected: z.boolean(),
});

tripsRouter.patch("/:tripId/route/selections", async (req: AuthedRequest, res) => {
  const access = await assertTripMember(req.params.tripId!, req.user!.sub);
  if (!access) return res.status(404).json({ error: "Trip not found" });
  const parsed = selectionSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Invalid payload" });

  const trip = access.trip;
  const route =
    (trip.route_json as Record<string, unknown> | null) ?? {
      destination: "",
      points: [],
      totalDuration: "",
      description: "",
      memberSelections: {},
    };
  const userId = req.user!.sub;
  const selections = (route.memberSelections as Record<string, string[]>) ?? {};
  const current = selections[userId] ?? [];
  const next = parsed.data.selected
    ? current.includes(parsed.data.activityId)
      ? current
      : [...current, parsed.data.activityId]
    : current.filter((id) => id !== parsed.data.activityId);
  route.memberSelections = { ...selections, [userId]: next };

  await query("UPDATE trips SET route_json = $1::jsonb, updated_at = now() WHERE id = $2", [
    JSON.stringify(route),
    trip.id,
  ]);
  await touchTrip(trip.id);
  hub.broadcast(trip.id, { type: "route_updated" }, { exceptUser: userId });
  res.json({ route });
});

export { ensureMember, touchTrip };
