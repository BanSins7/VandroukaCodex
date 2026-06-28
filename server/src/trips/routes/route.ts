import { Router } from "express";
import { z } from "zod";
import { query, withTransaction } from "../../db.js";
import type { AuthedRequest } from "../../auth/middleware.js";
import { assertTripMember } from "../access.js";
import { touchTrip } from "../onboarding.js";
import { safeJSON } from "../mapper.js";
import { hub } from "../../ws/hub.js";
import { uuid } from "../../lib/ids.js";
import { rebuildCalendarFromRouteInTx } from "../calendarFromRoute.js";

export const routeRouter = Router({ mergeParams: true });

const stopSchema = z.object({
  id: z.string().optional(),
  day: z.number().int(),
  time: z.string(),
  name: z.string(),
  description: z.string().optional(),
  coordinates: z.tuple([z.number(), z.number()]),
  image: z.string().optional(),
  tags: z.array(z.any()).optional(),
  show_start: z.boolean().optional(),
  showStart: z.boolean().optional(),
  position: z.number().optional(),
});

const legSchema = z.object({
  id: z.string().optional(),
  from_stop_id: z.string().optional(),
  fromStopId: z.string().optional(),
  to_stop_id: z.string().optional(),
  toStopId: z.string().optional(),
  mode: z.enum(["drive", "bus", "train", "flight", "walk"]),
  duration: z.string(),
  distance: z.string(),
  via: z.string().optional(),
  booked_booking_id: z.string().optional().nullable(),
  bookedBookingId: z.string().optional().nullable(),
  position: z.number().optional(),
});

const routePutSchema = z.object({
  stops: z.array(stopSchema),
  legs: z.array(legSchema),
});

routeRouter.get("/", async (req: AuthedRequest, res) => {
  const tripId = req.params.tripId!;
  const access = await assertTripMember(tripId, req.user!.sub);
  if (!access) return res.status(404).json({ error: "Trip not found" });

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
    position: number;
  }>(
    `SELECT id, day, time, name, description, lat, lng, image, tags_json, show_start, position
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
    booked_booking_id: string | null;
    position: number;
  }>(
    `SELECT id, from_stop_id, to_stop_id, mode, duration, distance, via, booked_booking_id, position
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
      booked_booking_id: l.booked_booking_id,
      bookedBookingId: l.booked_booking_id,
    })),
  });
});

routeRouter.put("/", async (req: AuthedRequest, res) => {
  const tripId = req.params.tripId!;
  const access = await assertTripMember(tripId, req.user!.sub);
  if (!access) return res.status(404).json({ error: "Trip not found" });

  const parsed = routePutSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Invalid payload" });

  const stopIdMap = new Map<string, string>();

  await withTransaction(async (client) => {
    await client.query("DELETE FROM route_legs WHERE trip_id = $1", [tripId]);
    await client.query("DELETE FROM route_stops WHERE trip_id = $1", [tripId]);

    for (const [idx, stop] of parsed.data.stops.entries()) {
      const clientId = stop.id ?? `stop-${idx}`;
      const newId = uuid();
      stopIdMap.set(clientId, newId);
      const [lat, lng] = stop.coordinates;
      await client.query(
        `INSERT INTO route_stops (id, trip_id, day, time, name, description, lat, lng, image, tags_json, show_start, position)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10::jsonb, $11, $12)`,
        [
          newId,
          tripId,
          stop.day,
          stop.time,
          stop.name,
          stop.description ?? "",
          lat,
          lng,
          stop.image ?? null,
          JSON.stringify(stop.tags ?? []),
          stop.show_start ?? stop.showStart ?? false,
          stop.position ?? idx,
        ]
      );
    }

    for (const [idx, leg] of parsed.data.legs.entries()) {
      const fromRaw = leg.from_stop_id ?? leg.fromStopId ?? "";
      const toRaw = leg.to_stop_id ?? leg.toStopId ?? "";
      const fromId = stopIdMap.get(fromRaw) ?? fromRaw;
      const toId = stopIdMap.get(toRaw) ?? toRaw;
      const legId = uuid();
      await client.query(
        `INSERT INTO route_legs (id, trip_id, from_stop_id, to_stop_id, mode, duration, distance, via, booked_booking_id, position)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
        [
          legId,
          tripId,
          fromId,
          toId,
          leg.mode,
          leg.duration,
          leg.distance,
          leg.via ?? null,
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
    position: number;
  }>(
    `SELECT id, day, time, name, description, lat, lng, image, tags_json, show_start, position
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
    booked_booking_id: string | null;
    position: number;
  }>(
    `SELECT id, from_stop_id, to_stop_id, mode, duration, distance, via, booked_booking_id, position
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
      booked_booking_id: l.booked_booking_id,
      bookedBookingId: l.booked_booking_id,
    })),
  });
});
