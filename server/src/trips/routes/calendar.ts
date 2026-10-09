import { Router } from "express";
import { z } from "zod";
import { query, withTransaction } from "../../db.js";
import type { AuthedRequest } from "../../auth/middleware.js";
import { assertTripMember, authorizeTrip } from "../access.js";
import { touchTrip } from "../onboarding.js";
import { safeJSON } from "../mapper.js";
import { hub } from "../../ws/hub.js";
import { uuid } from "../../lib/ids.js";
import { toDateKey } from "../../lib/dates.js";
import { syncRouteFromCalendar } from "../routeFromCalendar.js";
import { catalogPhotoPublicPath } from "../../catalog/photos.js";
import { ensureCalendarMatchesRoute } from "../calendarFromRoute.js";
import { loadTripTravelDates } from "../../lib/tripTravelDates.js";
import { strictIsoDate } from "../../lib/strictTripDates.js";

export const calendarRouter = Router({ mergeParams: true });

calendarRouter.get("/", async (req: AuthedRequest, res) => {
  const tripId = req.params.tripId!;
  const access = await authorizeTrip(tripId, req.user!.sub, "calendar:read");
  if (!access.ok) return res.status(access.status).json({ error: access.error, code: access.code });

  const from = typeof req.query.from === "string" ? req.query.from : null;
  const to = typeof req.query.to === "string" ? req.query.to : null;

  // Route saves normally rebuild the calendar transactionally. Repair only a
  // detected route/calendar count mismatch here so legacy or interrupted saves
  // cannot leave Route Plan and Calendar out of sync. This never mutates route data.
  await ensureCalendarMatchesRoute(tripId);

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

  events = events.filter((event) => /^\d{4}-\d{2}-\d{2}$/.test(toDateKey(event.date)));

  // Existing calendars may predate stored-photo propagation. Enrich route-stop
  // events at read time so canonical catalog photos appear immediately without
  // requiring users to rebuild the trip first.
  const routeStopPhotos = await query<{
    stop_id: string;
    place_id: string | null;
    image: string | null;
    stop_type: string;
    requires_user_choice: boolean;
    has_stored_photo: boolean;
  }>(
    `SELECT rs.id AS stop_id, rs.place_id, rs.image, rs.stop_type, rs.requires_user_choice,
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

  // Keep legacy/synthetic rows invisible without rewriting the calendar on GET.
  const validRouteEventIds = new Set(
    routeStopPhotos
      .filter((stop) => stop.stop_type !== "free-day" && !stop.requires_user_choice)
      .map((stop) => `cal-stop-${tripId}-${stop.stop_id}`)
  );
  const hiddenEventIds = new Set(
    routeStopPhotos
      .filter((stop) => stop.stop_type === "free-day" || stop.requires_user_choice)
      .map((stop) => `cal-stop-${tripId}-${stop.stop_id}`)
  );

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
    if (
      hiddenEventIds.has(e.id) ||
      e.id.startsWith("cal-leg-") ||
      e.id.startsWith("local-route-") ||
      (e.id.startsWith("cal-stop-") && !validRouteEventIds.has(e.id)) ||
      e.type === "note"
    ) continue;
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
  date: z.string().refine(strictIsoDate),
  type: z.enum(["flight", "hotel", "activity", "walk", "route-stop", "restaurant", "fuel", "transport"]),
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

/** Prevent user-added events from silently expanding the committed travel window. */
async function eventDatesWithinTrip(tripId: string, dates: string[]): Promise<boolean> {
  return withTransaction(async (client) => {
    const window = await loadTripTravelDates(client, tripId);
    return !window || dates.every((date) => date >= window.startDate && date <= window.endDate);
  });
}

calendarRouter.put("/events", async (req: AuthedRequest, res) => {
  const tripId = req.params.tripId!;
  const access = await assertTripMember(tripId, req.user!.sub, "calendar:write");
  if (!access) return res.status(404).json({ error: "Trip not found" });

  const parsed = eventSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Invalid payload" });

  if (!(await eventDatesWithinTrip(tripId, [parsed.data.date]))) {
    return res.status(409).json({ error: "Event is outside trip dates", code: "CALENDAR_DATE_OUT_OF_RANGE" });
  }
  const id = parsed.data.id ?? uuid();
  const saved = await query<{ id: string }>(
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
       position = EXCLUDED.position
     WHERE calendar_events.trip_id = EXCLUDED.trip_id
     RETURNING id`,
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
  if (saved.length !== 1) return res.status(409).json({ error: "Event belongs to another trip", code: "CALENDAR_EVENT_ID_CONFLICT" });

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

  if (!(await eventDatesWithinTrip(tripId, parsed.data.events.map((event) => event.date)))) {
    return res.status(409).json({ error: "Events are outside trip dates", code: "CALENDAR_DATE_OUT_OF_RANGE" });
  }
  // Duplicated IDs and foreign-trip IDs must not partially update the batch.
  const requestedIds = parsed.data.events.map((event) => event.id).filter((id): id is string => Boolean(id));
  if (new Set(requestedIds).size !== requestedIds.length) {
    return res.status(400).json({ error: "Duplicate event IDs", code: "CALENDAR_DUPLICATE_IDS" });
  }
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

  const saved = await withTransaction(async (client) => {
    // Lock any existing rows, then block cross-trip conflicts before any upsert.
    if (requestedIds.length > 0) {
      const existing = await client.query<{ id: string; trip_id: string }>(
        `SELECT id, trip_id FROM calendar_events WHERE id = ANY($1::text[]) FOR UPDATE`,
        [requestedIds]
      );
      if (existing.rows.some((event) => event.trip_id !== tripId)) return null;
    }
    const result = await client.query<{ id: string }>(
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
       position = EXCLUDED.position
     WHERE calendar_events.trip_id = EXCLUDED.trip_id
     RETURNING id`,
    values,
    );
    if (result.rows.length !== parsed.data.events.length) throw new Error("Calendar event upsert failed");
    return result.rows;
  });
  if (!saved) {
    // In PostgreSQL a conflicting row can be skipped by ON CONFLICT WHERE.
    // Pre-checking conflicts in a transaction prevents any partial writes.
    return res.status(409).json({ error: "Event belongs to another trip", code: "CALENDAR_EVENT_ID_CONFLICT" });
  }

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
