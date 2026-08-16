import { Router } from "express";
import { z } from "zod";
import { query } from "../../db.js";
import type { AuthedRequest } from "../../auth/middleware.js";
import { assertTripMember, authorizeTrip } from "../access.js";
import { touchTrip } from "../onboarding.js";
import { safeJSON } from "../mapper.js";
import { hub } from "../../ws/hub.js";
import { uuid } from "../../lib/ids.js";
import { toDateKey } from "../../lib/dates.js";
import { tripDurationDays } from "../../lib/tripTravelDates.js";
import { rebuildCalendarFromRoute } from "../calendarFromRoute.js";
import { syncRouteFromCalendar } from "../routeFromCalendar.js";
import { rebuildRouteFromLocationSelections } from "../routeFromSelections.js";
import { catalogPhotoPublicPath } from "../../catalog/photos.js";

export const calendarRouter = Router({ mergeParams: true });

calendarRouter.get("/", async (req: AuthedRequest, res) => {
  const tripId = req.params.tripId!;
  const access = await authorizeTrip(tripId, req.user!.sub, "calendar:read");
  if (!access.ok) return res.status(access.status).json({ error: access.error, code: access.code });

  const from = typeof req.query.from === "string" ? req.query.from : null;
  const to = typeof req.query.to === "string" ? req.query.to : null;

  // Repair trips whose dates were shortened before date/route synchronization
  // existed. This is intentionally one-way: only impossible route days beyond
  // the persisted end date trigger a rebuild.
  const tripDates = await query<{ start_date: string | null; end_date: string | null }>(
    "SELECT start_date::text, end_date::text FROM trips WHERE id = $1",
    [tripId]
  );
  const startDate = toDateKey(tripDates[0]?.start_date);
  const endDate = toDateKey(tripDates[0]?.end_date);
  if (startDate && endDate) {
    const expectedDays = tripDurationDays(startDate, endDate);
    const routeDay = await query<{ max_day: number | null }>(
      "SELECT MAX(day)::int AS max_day FROM route_stops WHERE trip_id = $1",
      [tripId]
    );
    if ((routeDay[0]?.max_day ?? 0) > expectedDays) {
      const selectionCount = await query<{ count: number }>(
        "SELECT COUNT(*)::int AS count FROM trip_location_selections WHERE trip_id = $1",
        [tripId]
      );
      if ((selectionCount[0]?.count ?? 0) > 0) {
        await rebuildRouteFromLocationSelections(tripId);
      } else {
        await rebuildCalendarFromRoute(tripId);
      }
    }
  }

  let eventsQuery = `SELECT * FROM calendar_events WHERE trip_id = $1`;
  const params: unknown[] = [tripId];
  if (from && to) {
    eventsQuery += ` AND date >= $2 AND date <= $3`;
    params.push(from, to);
  }
  eventsQuery += ` ORDER BY date ASC, position ASC`;

  let events = await query<{
    id: string;
    date: string;
    type: string;
    title_key: string | null;
    title: string;
    tag_key: string | null;
    tag: string | null;
    lines_json: unknown;
    image: string | null;
    booking_id: string | null;
    start_time: string | null;
  }>(eventsQuery, params);

  const hasInvalidDates = events.some((e) => !/^\d{4}-\d{2}-\d{2}$/.test(toDateKey(e.date)));
  if (hasInvalidDates) {
    await rebuildCalendarFromRoute(tripId);
    events = await query<typeof events[0]>(eventsQuery, params);
  }

  // Existing calendars may predate stored-photo propagation. Enrich route-stop
  // events at read time so canonical catalog photos appear immediately without
  // requiring users to rebuild the trip first.
  const routeStopPhotos = await query<{
    stop_id: string;
    place_id: string | null;
    image: string | null;
    stop_type: string;
    has_stored_photo: boolean;
  }>(
    `SELECT rs.id AS stop_id, rs.place_id, rs.image, rs.stop_type,
            (lcp.catalog_id IS NOT NULL) AS has_stored_photo
     FROM route_stops rs
     LEFT JOIN location_catalog_photos lcp ON lcp.catalog_id = rs.place_id
     WHERE rs.trip_id = $1`,
    [tripId]
  );
  const routeStopImageByEventId = new Map(
    routeStopPhotos.map((stop) => [
      `cal-stop-${tripId}-${stop.stop_id}`,
      (stop.place_id && stop.has_stored_photo ? catalogPhotoPublicPath(stop.place_id) : null) ||
        stop.image?.trim() ||
        undefined,
    ])
  );

  // Older calendars can still contain derived records for free-day placeholders.
  // Hide them at read time as well as preventing new ones during rebuilds.
  const freeDayStopIds = new Set(routeStopPhotos.filter((stop) => stop.stop_type === "free-day").map((stop) => stop.stop_id));
  const hiddenEventIds = new Set(
    routeStopPhotos
      .filter((stop) => stop.stop_type === "free-day")
      .map((stop) => `cal-stop-${tripId}-${stop.stop_id}`)
  );
  if (freeDayStopIds.size > 0) {
    const freeDayLegs = await query<{ id: string; from_stop_id: string; to_stop_id: string }>(
      `SELECT id, from_stop_id, to_stop_id FROM route_legs WHERE trip_id = $1`,
      [tripId]
    );
    for (const leg of freeDayLegs) {
      if (freeDayStopIds.has(leg.from_stop_id) || freeDayStopIds.has(leg.to_stop_id)) {
        hiddenEventIds.add(`cal-leg-${tripId}-${leg.id}`);
      }
    }
  }

  const meta = await query<{
    date: string;
    is_highlighted: boolean;
    empty_state: string | null;
    alesya_hint_json: unknown;
  }>("SELECT date, is_highlighted, empty_state, alesya_hint_json FROM calendar_day_meta WHERE trip_id = $1", [
    tripId,
  ]);

  const dayMap = new Map<string, {
    date: string;
    is_highlighted?: boolean;
    empty_state?: string;
    events: unknown[];
    alesya_hint?: unknown;
  }>();

  for (const m of meta) {
    const dateKey = toDateKey(m.date);
    dayMap.set(dateKey, {
      date: dateKey,
      is_highlighted: m.is_highlighted,
      empty_state: m.empty_state ?? undefined,
      events: [],
      alesya_hint: safeJSON(m.alesya_hint_json, undefined),
    });
  }

  for (const e of events) {
    if (hiddenEventIds.has(e.id)) continue;
    const dateKey = toDateKey(e.date);
    if (!dayMap.has(dateKey)) {
      dayMap.set(dateKey, { date: dateKey, events: [] });
    }
    dayMap.get(dateKey)!.events.push({
      id: e.id,
      type: e.type,
      date: dateKey,
      title_key: e.title_key,
      title: e.title,
      tag_key: e.tag_key,
      tag: e.tag,
      lines: safeJSON(e.lines_json, []),
      image: routeStopImageByEventId.get(e.id) ?? e.image ?? undefined,
      booking_id: e.booking_id,
      time: e.start_time ? String(e.start_time).slice(0, 5) : undefined,
    });
  }

  res.json({
    days: Array.from(dayMap.values()).sort((a, b) => a.date.localeCompare(b.date)),
  });
});

const eventSchema = z.object({
  id: z.string().optional(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  type: z.enum(["flight", "hotel", "activity", "walk", "route-stop", "restaurant", "fuel", "note", "transport"]),
  title: z.string().trim().min(1).max(200),
  title_key: z.string().optional(),
  tag: z.string().optional(),
  tag_key: z.string().optional(),
  lines: z.array(z.any()).optional(),
  image: z.string().optional(),
  booking_id: z.string().optional().nullable(),
  time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).optional(),
  position: z.number().int().min(0).max(500).optional(),
});

calendarRouter.put("/events", async (req: AuthedRequest, res) => {
  const tripId = req.params.tripId!;
  const access = await assertTripMember(tripId, req.user!.sub, "calendar:write");
  if (!access) return res.status(404).json({ error: "Trip not found" });

  const parsed = eventSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Invalid payload" });

  const id = parsed.data.id ?? uuid();
  await query(
    `INSERT INTO calendar_events (id, trip_id, date, type, title_key, title, tag_key, tag, lines_json, image, booking_id, start_time, position)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb, $10, $11, $12::time, $13)
     ON CONFLICT (id) DO UPDATE SET
       date = EXCLUDED.date,
       type = EXCLUDED.type,
       title_key = EXCLUDED.title_key,
       title = EXCLUDED.title,
       tag_key = EXCLUDED.tag_key,
       tag = EXCLUDED.tag,
       lines_json = EXCLUDED.lines_json,
       image = EXCLUDED.image,
       booking_id = EXCLUDED.booking_id,
       start_time = EXCLUDED.start_time,
       position = EXCLUDED.position`,
    [
      id,
      tripId,
      parsed.data.date,
      parsed.data.type,
      parsed.data.title_key ?? null,
      parsed.data.title,
      parsed.data.tag_key ?? null,
      parsed.data.tag ?? null,
      JSON.stringify(parsed.data.lines ?? []),
      parsed.data.image ?? null,
      parsed.data.booking_id ?? null,
      parsed.data.time ?? null,
      parsed.data.position ?? 0,
    ]
  );

  await touchTrip(tripId);
  hub.broadcast(tripId, { type: "calendar_updated" });
  res.json({ id });
});

calendarRouter.put("/events/batch", async (req: AuthedRequest, res) => {
  const tripId = req.params.tripId!;
  const access = await assertTripMember(tripId, req.user!.sub, "calendar:write");
  if (!access) return res.status(404).json({ error: "Trip not found" });

  const parsed = z.object({ events: z.array(eventSchema).min(1).max(200) }).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Invalid payload" });

  const values: unknown[] = [];
  const tuples = parsed.data.events.map((event, index) => {
    const offset = index * 13;
    values.push(
      event.id ?? uuid(),
      tripId,
      event.date,
      event.type,
      event.title_key ?? null,
      event.title,
      event.tag_key ?? null,
      event.tag ?? null,
      JSON.stringify(event.lines ?? []),
      event.image ?? null,
      event.booking_id ?? null,
      event.time ?? null,
      event.position ?? 0,
    );
    return `($${offset + 1}, $${offset + 2}, $${offset + 3}, $${offset + 4}, $${offset + 5}, $${offset + 6}, $${offset + 7}, $${offset + 8}, $${offset + 9}::jsonb, $${offset + 10}, $${offset + 11}, $${offset + 12}::time, $${offset + 13})`;
  });

  await query(
    `INSERT INTO calendar_events (
       id, trip_id, date, type, title_key, title, tag_key, tag, lines_json, image, booking_id, start_time, position
     )
     VALUES ${tuples.join(", ")}
     ON CONFLICT (id) DO UPDATE SET
       date = EXCLUDED.date,
       type = EXCLUDED.type,
       title_key = EXCLUDED.title_key,
       title = EXCLUDED.title,
       tag_key = EXCLUDED.tag_key,
       tag = EXCLUDED.tag,
       lines_json = EXCLUDED.lines_json,
       image = EXCLUDED.image,
       booking_id = EXCLUDED.booking_id,
       start_time = EXCLUDED.start_time,
       position = EXCLUDED.position`,
    values,
  );

  await touchTrip(tripId);
  hub.broadcast(tripId, { type: "calendar_updated" });
  res.json({ updated: parsed.data.events.length });
});

calendarRouter.post("/sync-route", async (req: AuthedRequest, res) => {
  const tripId = req.params.tripId!;
  const access = await assertTripMember(tripId, req.user!.sub, "calendar:write");
  if (!access) return res.status(404).json({ error: "Trip not found" });

  const updated = await syncRouteFromCalendar(tripId, req.user!.sub);
  res.json({ synced: updated });
});

calendarRouter.delete("/events/:eventId", async (req: AuthedRequest, res) => {
  const tripId = req.params.tripId!;
  const access = await assertTripMember(tripId, req.user!.sub, "calendar:write");
  if (!access) return res.status(404).json({ error: "Trip not found" });

  await query("DELETE FROM calendar_events WHERE id = $1 AND trip_id = $2", [
    req.params.eventId,
    tripId,
  ]);
  await touchTrip(tripId);
  hub.broadcast(tripId, { type: "calendar_updated" });
  res.status(204).end();
});
