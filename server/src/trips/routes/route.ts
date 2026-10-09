import { Router } from "express";
import { z } from "zod";
import { query, withTransaction } from "../../db.js";
import type { AuthedRequest } from "../../auth/middleware.js";
import { assertTripMember, authorizeTrip } from "../access.js";
import { touchTrip } from "../onboarding.js";
import { safeJSON } from "../mapper.js";
import { loadRouteSection } from "../sectionLoaders.js";
import { hub } from "../../ws/hub.js";
import { uuid } from "../../lib/ids.js";
import { rebuildCalendarFromRouteInTx } from "../calendarFromRoute.js";
import { getEffectiveBillingAccess } from "../../billing/service.js";
import { estimateLocalTransportBetweenCoordinates } from "../transportEstimator.js";
import { routeGraphIssues } from "../routeGraphValidation.js";

export const routeRouter = Router({ mergeParams: true });

const stopSchema = z.object({
  id: z.string().optional(),
  type: z
    .enum(["attraction", "accommodation", "restaurant", "transport", "fuel", "walk", "note", "service", "start", "custom", "free-day"])
    .optional(),
  placeId: z.string().nullable().optional(),
  place_id: z.string().nullable().optional(),
  anchorId: z.string().nullable().optional(),
  day: z.number().int(),
  time: z.string(),
  name: z.string(),
  description: z.string().optional(),
  coordinates: z
    .tuple([z.number().min(-90).max(90), z.number().min(-180).max(180)])
    .refine(([lat, lng]) => lat !== 0 || lng !== 0, "Coordinates cannot be [0,0]"),
  image: z.string().nullable().optional(),
  tags: z.array(z.any()).optional(),
  show_start: z.boolean().optional(),
  showStart: z.boolean().optional(),
  city: z.string().nullable().optional(),
  region: z.string().nullable().optional(),
  source: z
    .enum(["site-places", "provider", "external-search", "estimated", "user-choice"])
    .optional(),
  requiresUserChoice: z.boolean().optional(),
  requires_user_choice: z.boolean().optional(),
  actionUrl: z.string().nullable().optional(),
  action_url: z.string().nullable().optional(),
  cost: z.unknown().optional(),
  cost_json: z.unknown().optional(),
  estimatedDurationMinutes: z.number().int().nullable().optional(),
  estimated_duration_minutes: z.number().int().nullable().optional(),
  position: z.number().optional(),
});

const legSchema = z.object({
  id: z.string().optional(),
  from_stop_id: z.string().optional(),
  fromStopId: z.string().optional(),
  to_stop_id: z.string().optional(),
  toStopId: z.string().optional(),
  mode: z.enum(["drive", "bus", "train", "flight", "walk", "transit"]),
  duration: z.string(),
  distance: z.string(),
  via: z.string().optional(),
  segments: z.array(z.unknown()).optional(),
  segments_json: z.array(z.unknown()).optional(),
  booked_booking_id: z.string().optional().nullable(),
  bookedBookingId: z.string().optional().nullable(),
  position: z.number().optional(),
});

const routePutSchema = z.object({
  stops: z.array(stopSchema),
  legs: z.array(legSchema),
}).superRefine((route, ctx) => {
  for (const issue of routeGraphIssues(route)) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: issue.path, message: issue.code });
  }
});

function countedRoutePointCount(stops: z.infer<typeof stopSchema>[]): number {
  return stops.filter((stop) => {
    const type = stop.type ?? "attraction";
    // Automatically generated meal/stay/transit/service slots do not consume the
    // free tourist-point allowance. Catalog attractions and manual custom POIs do.
    return type === "attraction" || type === "custom";
  }).length;
}

function fallbackStopName(stop: z.infer<typeof stopSchema>, index: number): string {
  const name = stop.name?.trim() ?? "";
  if (name && !/нет названия|без названия|no name|untitled|unknown/i.test(name)) return name;
  const day = Number.isFinite(stop.day) ? stop.day : index + 1;
  if (stop.type === "accommodation") return `Accommodation, day ${day}`;
  if (stop.type === "restaurant") return `Meal stop, day ${day}`;
  return `Route stop ${index + 1}`;
}

function formatEstimatedDuration(minutes: number): string {
  const total = Math.max(1, Math.round(minutes));
  const hours = Math.floor(total / 60);
  const rest = total % 60;
  if (hours > 0 && rest > 0) return `≈${hours} ч ${rest} мин`;
  if (hours > 0) return `≈${hours} ч`;
  return `≈${rest} мин`;
}

function formatEstimatedDistance(km: number): string {
  if (!Number.isFinite(km) || km <= 0) return "—";
  if (km < 1) return `≈${Math.max(1, Math.round(km * 1000))} м`;
  return `≈${km < 10 ? km.toFixed(1) : Math.round(km)} км`;
}

routeRouter.get("/", async (req: AuthedRequest, res) => {
  const tripId = req.params.tripId!;
  const access = await authorizeTrip(tripId, req.user!.sub, "route:read");
  if (!access.ok) return res.status(access.status).json({ error: access.error, code: access.code });

  // Route reads are intentionally side-effect free. Legacy synthetic stops
  // are filtered by loadRouteSection; opening the route must never rebuild or
  // redistribute user-selected points.

  res.json(await loadRouteSection(tripId));
});

routeRouter.put("/", async (req: AuthedRequest, res) => {
  const tripId = req.params.tripId!;
  const access = await assertTripMember(tripId, req.user!.sub, "route:write");
  if (!access) return res.status(404).json({ error: "Trip not found" });

  const parsed = routePutSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Invalid payload" });

  const billing = await getEffectiveBillingAccess(req.user!.sub, tripId);
  if (billing.tier === "FREE" && countedRoutePointCount(parsed.data.stops) > 5) {
    return res.status(402).json({
      error: "The free plan allows up to 5 route points",
      code: "ROUTE_POINT_LIMIT",
      maxRoutePoints: 5,
    });
  }

  const stopIdMap = new Map<string, string>();
  const stopMetaById = new Map<string, { coordinates: [number, number]; type: string }>();

  await withTransaction(async (client) => {
    // Serialize full route replacements for this trip. This prevents two requests
    // from interleaving DELETE/INSERT operations across their transactions.
    const locked = await client.query("SELECT id FROM trips WHERE id = $1 FOR UPDATE", [tripId]);
    if (!locked.rowCount) throw new Error("Trip not found during route save");
    await client.query("DELETE FROM route_legs WHERE trip_id = $1", [tripId]);
    await client.query("DELETE FROM route_stops WHERE trip_id = $1", [tripId]);

    for (const [idx, stop] of parsed.data.stops.entries()) {
      const clientId = stop.id ?? `stop-${idx}`;
      const newId = uuid();
      stopIdMap.set(clientId, newId);
      stopMetaById.set(newId, { coordinates: stop.coordinates, type: stop.type ?? "attraction" });
      const [lat, lng] = stop.coordinates;
      const cost = stop.cost ?? stop.cost_json ?? null;
      await client.query(
        `INSERT INTO route_stops (
           id, trip_id, day, time, name, description, lat, lng, image, tags_json, show_start, position,
           stop_type, place_id, city, region, source, requires_user_choice, action_url, cost_json,
           estimated_duration_minutes
         )
         VALUES (
           $1, $2, $3, $4, $5, $6, $7, $8, $9, $10::jsonb, $11, $12,
           $13, $14, $15, $16, $17, $18, $19, $20::jsonb, $21
         )`,
        [
          newId,
          tripId,
          stop.day,
          stop.time,
          fallbackStopName(stop, idx),
          stop.description ?? "",
          lat,
          lng,
          stop.image ?? null,
          JSON.stringify(stop.tags ?? []),
          stop.show_start ?? stop.showStart ?? false,
          stop.position ?? idx,
          stop.type ?? "attraction",
          stop.place_id ?? stop.placeId ?? (stop.type === "attraction" ? stop.id ?? null : null),
          stop.city ?? null,
          stop.region ?? null,
          stop.source ?? (stop.type === "attraction" || !stop.type ? "site-places" : "external-search"),
          stop.requires_user_choice ?? stop.requiresUserChoice ?? false,
          stop.action_url ?? stop.actionUrl ?? null,
          cost ? JSON.stringify(cost) : null,
          stop.estimated_duration_minutes ?? stop.estimatedDurationMinutes ?? null,
        ]
      );
    }

    for (const [idx, leg] of parsed.data.legs.entries()) {
      const fromRaw = leg.from_stop_id ?? leg.fromStopId ?? "";
      const toRaw = leg.to_stop_id ?? leg.toStopId ?? "";
      // Never use arbitrary client-provided route_stops IDs as foreign keys.
      // Both endpoints must come from the stops in this same submission.
      const fromId = stopIdMap.get(fromRaw)!;
      const toId = stopIdMap.get(toRaw)!;
      const legId = uuid();
      const fromMeta = stopMetaById.get(fromId);
      const toMeta = stopMetaById.get(toId);
      const estimate =
        fromMeta && toMeta && fromMeta.type !== "free-day" && toMeta.type !== "free-day"
          ? estimateLocalTransportBetweenCoordinates(
              { lat: fromMeta.coordinates[0], lon: fromMeta.coordinates[1] },
              { lat: toMeta.coordinates[0], lon: toMeta.coordinates[1] },
              leg.mode
            )
          : null;
      const duration = estimate ? formatEstimatedDuration(estimate.durationMinutes) : leg.duration;
      const distance = estimate ? formatEstimatedDistance(estimate.distanceKm) : leg.distance;
      const via = estimate?.via.length ? estimate.via.join(" → ") : (leg.via ?? null);
      await client.query(
        `INSERT INTO route_legs (id, trip_id, from_stop_id, to_stop_id, mode, duration, distance, via, segments_json, booked_booking_id, position)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb, $10, $11)`,
        [
          legId,
          tripId,
          fromId,
          toId,
          leg.mode,
          duration,
          distance,
          via,
          (leg.segments_json ?? leg.segments) ? JSON.stringify(leg.segments_json ?? leg.segments) : null,
          leg.booked_booking_id ?? leg.bookedBookingId ?? null,
          leg.position ?? idx,
        ]
      );
    }

    await rebuildCalendarFromRouteInTx(client, tripId);
  });

  await touchTrip(tripId);
  hub.broadcast(tripId, { type: "route_updated" });
  hub.broadcast(tripId, { type: "calendar_updated" });

  const stops = await query<{
    id: string;
    day: number;
    time: string;
    name: string;
    description: string;
    lat: string;
    lng: string;
    image: string | null;
    tags_json: unknown;
    show_start: boolean;
    stop_type: string;
    place_id: string | null;
    city: string | null;
    region: string | null;
    source: string;
    requires_user_choice: boolean;
    action_url: string | null;
    cost_json: unknown;
    estimated_duration_minutes: number | null;
    position: number;
  }>(
    `SELECT id, day, time, name, description, lat, lng, image, tags_json, show_start,
            stop_type, place_id, city, region, source, requires_user_choice, action_url,
            cost_json, estimated_duration_minutes, position
     FROM route_stops WHERE trip_id = $1 ORDER BY position ASC, day ASC, time ASC`,
    [tripId]
  );
  const legs = await query<{
    id: string;
    from_stop_id: string;
    to_stop_id: string;
    mode: string;
    duration: string;
    distance: string;
    via: string | null;
    segments_json: unknown;
    booked_booking_id: string | null;
    position: number;
  }>(
    `SELECT id, from_stop_id, to_stop_id, mode, duration, distance, via, segments_json, booked_booking_id, position
     FROM route_legs WHERE trip_id = $1 ORDER BY position ASC`,
    [tripId]
  );

  res.json({
    stops: stops.map((s) => ({
      id: s.id,
      day: s.day,
      time: s.time,
      name: s.name,
      description: s.description,
      coordinates: [Number(s.lat), Number(s.lng)] as [number, number],
      image: s.image ?? undefined,
      tags: safeJSON(s.tags_json, []),
      show_start: s.show_start,
      showStart: s.show_start,
      type: s.stop_type,
      place_id: s.place_id,
      placeId: s.place_id ?? undefined,
      city: s.city ?? undefined,
      region: s.region ?? undefined,
      source: s.source,
      requires_user_choice: s.requires_user_choice,
      requiresUserChoice: s.requires_user_choice,
      action_url: s.action_url,
      actionUrl: s.action_url ?? undefined,
      cost: safeJSON(s.cost_json, undefined),
      estimated_duration_minutes: s.estimated_duration_minutes,
      estimatedDurationMinutes: s.estimated_duration_minutes ?? undefined,
    })),
    legs: legs.map((l) => ({
      id: l.id,
      from_stop_id: l.from_stop_id,
      fromStopId: l.from_stop_id,
      to_stop_id: l.to_stop_id,
      toStopId: l.to_stop_id,
      mode: l.mode,
      duration: l.duration,
      distance: l.distance,
      via: l.via ?? undefined,
      segments: safeJSON(l.segments_json, undefined),
      segments_json: safeJSON(l.segments_json, undefined),
      booked_booking_id: l.booked_booking_id,
      bookedBookingId: l.booked_booking_id,
    })),
  });
});
