import { Router, type Response } from "express";
import { z } from "zod";
import { query, queryOne, withTransaction } from "../../db.js";
import type { TripRow } from "../../db/types.js";
import { uuid } from "../../lib/ids.js";
import { requireAuth, type AuthedRequest } from "../../auth/middleware.js";
import { assertTripMember, authorizeTrip, tripPermissions, type TripCapability } from "../access.js";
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
import { createTripReadonlyShareLink, loadReadonlyTripShare } from "../shareService.js";
import { chatRouter } from "./chat.js";
import { pollsRouter } from "./polls.js";
import { routeRouter } from "./route.js";
import { budgetRouter } from "./budget.js";
import { calendarRouter } from "./calendar.js";
import { bookingsRouter } from "./bookings.js";
import { locationsRouter } from "./locations.js";
import { tasksRouter } from "./tasks.js";
import { membersRouter } from "./members.js";
import { creationRouter } from "./creation.js";
import { workspaceRouter } from "./workspace.js";
import { participantTransportRouter } from "./participantTransport.js";
import { getEffectiveBillingAccess } from "../../billing/service.js";
import {
  defaultTripCreationState,
  ensureTripCreationState,
} from "../creationState.js";
import {
  GroupServiceError,
  acceptGroupInvite,
  declineGroupInvite,
  inspectGroupInvite,
} from "../groupService.js";

export const tripsRouter = Router();

const joinSchema = z.object({ token: z.string().min(1) });

function membersForRole<T extends { email?: string }>(members: T[], role: "organizer" | "member" | "curator") {
  return role === "curator" ? members.map((member) => ({ ...member, email: "" })) : members;
}

async function markInviteNotificationRead(userId: string, token: string) {
  await query(
    `UPDATE user_notifications
     SET read_at = COALESCE(read_at, now())
     WHERE user_id = $1 AND action_url = $2`,
    [userId, `/join?token=${encodeURIComponent(token)}`],
  );
}

function inviteError(res: Response, error: unknown) {
  if (error instanceof GroupServiceError) {
    return res.status(error.status).json({ error: error.message, code: error.code });
  }
  console.error("[invite] lifecycle failed", error);
  return res.status(500).json({ error: "Invite operation failed", code: "INVITE_OPERATION_FAILED" });
}

// Public, deliberately minimal invite preview. No member emails, notes, route,
// budget, chat, or other sensitive trip details are returned.
tripsRouter.get("/invites/:token", async (req, res: Response) => {
  try {
    return res.json(await inspectGroupInvite(req.params.token!));
  } catch (error) {
    return inviteError(res, error);
  }
});

tripsRouter.get("/shared/:token", async (req, res: Response) => {
  try {
    const shared = await loadReadonlyTripShare(req.params.token!);
    if (!shared) return res.status(404).json({ error: "Shared trip not found", code: "SHARED_TRIP_NOT_FOUND" });
    res.setHeader("Cache-Control", "private, no-store");
    return res.json(shared);
  } catch (error) {
    console.error("[trip-share] public read failed", error);
    return res.status(500).json({ error: "Shared trip unavailable", code: "SHARED_TRIP_UNAVAILABLE" });
  }
});

tripsRouter.use(requireAuth);

tripsRouter.post("/:tripId/share-link", async (req: AuthedRequest, res: Response) => {
  const access = await authorizeTrip(req.params.tripId!, req.user!.sub, "trip:read");
  if (!access.ok) return res.status(access.status).json({ error: access.error, code: access.code });
  if (access.access.role === "curator") {
    return res.status(403).json({ error: "Curators cannot create public share links", code: "TRIP_SHARE_FORBIDDEN" });
  }
  try {
    return res.status(201).json(await createTripReadonlyShareLink(req.params.tripId!, req.user!.sub));
  } catch (error) {
    console.error("[trip-share] create link failed", error);
    return res.status(500).json({ error: "Could not create share link", code: "TRIP_SHARE_CREATE_FAILED" });
  }
});

// ── POST /trips/join ───────────────────────────────────────────────────────────
tripsRouter.post("/join", async (req: AuthedRequest, res) => {
  const parsed = joinSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Invalid payload" });
  try {
    const token = parsed.data.token.trim();
    const result = await acceptGroupInvite(token, req.user!.sub);
    await markInviteNotificationRead(req.user!.sub, token);
    hub.broadcast(result.tripId, { type: "member_joined", userId: req.user!.sub });
    return res.json({ ok: true, ...result });
  } catch (error) {
    return inviteError(res, error);
  }
});

tripsRouter.post("/invites/:token/accept", async (req: AuthedRequest, res: Response) => {
  try {
    const token = req.params.token!;
    const result = await acceptGroupInvite(token, req.user!.sub);
    await markInviteNotificationRead(req.user!.sub, token);
    hub.broadcast(result.tripId, { type: "member_joined", userId: req.user!.sub });
    return res.json({ ok: true, ...result });
  } catch (error) {
    return inviteError(res, error);
  }
});

tripsRouter.post("/invites/:token/decline", async (req: AuthedRequest, res: Response) => {
  try {
    const token = req.params.token!;
    const result = await declineGroupInvite(token, req.user!.sub);
    await markInviteNotificationRead(req.user!.sub, token);
    hub.broadcast(result.tripId, { type: "group_invites_updated" });
    return res.json({ ok: true, ...result });
  } catch (error) {
    return inviteError(res, error);
  }
});

// Fail closed for legacy clients. A trip ID is never an invitation credential.
tripsRouter.post("/join-by-trip", (_req: AuthedRequest, res: Response) => {
  return res.status(410).json({
    error: "A valid invite token is required",
    code: "VALID_INVITE_REQUIRED",
  });
});

function capabilityForRequest(method: string, path: string): TripCapability | null {
  if (/^\/(?:invite|invites|members|leave|group)(?:\/|$)/.test(path)) return null;
  if (path.startsWith("/messages/read")) return "chat:read";
  if (path.startsWith("/messages")) return method === "GET" ? "chat:read" : "chat:write";
  if (path.startsWith("/route")) return method === "GET" ? "route:read" : "route:write";
  if (path.startsWith("/participant-transport")) {
    return method === "GET" ? "participant-transport:read" : "participant-transport:write";
  }
  if (path.startsWith("/calendar")) return method === "GET" ? "calendar:read" : "calendar:write";
  if (path.startsWith("/budget")) return method === "GET" ? "budget:read" : "budget:write";
  if (path.startsWith("/workspace")) return method === "GET" ? "trip:read" : "workspace:collaborate";
  if (path === "/" || path === "") {
    if (method === "GET") return "trip:read";
    if (method === "PATCH") return "trip:settings";
    if (method === "DELETE") return "trip:delete";
  }
  return "workspace:collaborate";
}

// One capability gate covers every trip sub-route, including legacy routers.
// Group lifecycle endpoints perform their more specific checks transactionally.
function isParticipantBillingProtectedPath(path: string): boolean {
  return /^\/(?:workspace|creation|messages|polls|route|participant-transport|budget|calendar|bookings|locations|tasks)(?:\/|$)/.test(path);
}

tripsRouter.use("/:tripId", async (req: AuthedRequest, res: Response, next) => {
  const capability = capabilityForRequest(req.method, req.path);
  if (!capability) return next();
  const result = await authorizeTrip(req.params.tripId!, req.user!.sub, capability);
  if (!result.ok) return res.status(result.status).json({ error: result.error, code: result.code });

  // Invited participants must complete the selected billing flow before they can
  // read or mutate the private trip workspace. Keep the trip shell/group lifecycle
  // available so they can see what they joined and reach the payment screen.
  if (result.access.role === "member" && isParticipantBillingProtectedPath(req.path)) {
    try {
      const billing = await getEffectiveBillingAccess(req.user!.sub, req.params.tripId!);
      if (billing.paymentRequired) {
        return res.status(402).json({
          error: "Payment is required to access this group workspace",
          code: "TRIP_PAYMENT_REQUIRED",
          billingMode: billing.billingMode,
          tripId: req.params.tripId,
        });
      }
    } catch (error) {
      console.error("[billing] trip workspace gate failed", error);
      return res.status(403).json({ error: "Trip access unavailable", code: "TRIP_ACCESS_UNAVAILABLE" });
    }
  }

  return next();
});

// ── GET /trips ─────────────────────────────────────────────────────────────────
tripsRouter.get("/", async (req: AuthedRequest, res) => {
  const userId = req.user!.sub;
  const rows = await query<TripRow>(
    `SELECT DISTINCT t.* FROM trips t
     LEFT JOIN trip_members tm ON tm.trip_id = t.id
     LEFT JOIN trip_curator_assignments ca
       ON ca.trip_id = t.id AND ca.user_id = $1 AND ca.status = 'active'
      AND ca.starts_at <= now() AND (ca.ends_at IS NULL OR ca.ends_at > now())
     WHERE t.owner_id = $1 OR tm.user_id = $1 OR ca.user_id = $1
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
      members: membersForRole(membersByTrip.get(t.id) ?? [], role),
      pending_invites: role === "organizer" ? invitesByTrip.get(t.id) ?? [] : [],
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
  const authorization = await authorizeTrip(req.params.tripId!, req.user!.sub, "trip:read");
  if (!authorization.ok) return res.status(authorization.status).json({ error: authorization.error, code: authorization.code });
  const access = authorization.access;
  const { trip, role } = access;
  const creationState = await ensureTripCreationState(trip.id);
  res.json({
    ...tripToApi(trip, tripPermissions(trip, req.user!.sub, role)),
    creationState,
    members: membersForRole(await tripMembers(trip.id), role),
    pending_invites: role === "organizer" ? await tripInvites(trip.id) : [],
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
  if (workspaceMode === "solo") {
    const switched = await withTransaction(async (client) => {
      await client.query("SELECT id FROM trips WHERE id = $1 FOR UPDATE", [trip.id]);
      const occupancy = await client.query<{ member_count: number }>(
        "SELECT count(*)::int AS member_count FROM trip_members WHERE trip_id = $1",
        [trip.id]
      );
      if ((occupancy.rows[0]?.member_count ?? 1) > 1) return false;

      // A solo trip must have no live invitation credentials. Revoke both
      // email and link invites so previously copied URLs cannot resurrect the group.
      await client.query(
        `UPDATE trip_group_invites
         SET status = 'revoked', revoked_at = now(), responded_at = COALESCE(responded_at, now()), updated_at = now()
         WHERE trip_id = $1 AND status = 'pending'`,
        [trip.id]
      );
      await client.query(
        "UPDATE trips SET workspace_mode = 'solo', updated_at = now() WHERE id = $1",
        [trip.id]
      );
      return true;
    });

    if (!switched) {
      return res.status(409).json({
        error: "Сначала удалите остальных участников группы, затем переключите поездку в индивидуальную",
        code: "WORKSPACE_MODE_GROUP_REQUIRED",
      });
    }
  }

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
tripsRouter.use("/:tripId/participant-transport", participantTransportRouter);
tripsRouter.use("/:tripId/budget", budgetRouter);
tripsRouter.use("/:tripId/calendar", calendarRouter);
tripsRouter.use("/:tripId/bookings", bookingsRouter);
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

  const billing = await getEffectiveBillingAccess(userId, trip.id);
  if (billing.tier === "FREE" && next.length > 5) {
    return res.status(402).json({
      error: "The free plan allows up to 5 route points",
      code: "ROUTE_POINT_LIMIT",
      maxRoutePoints: 5,
    });
  }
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
