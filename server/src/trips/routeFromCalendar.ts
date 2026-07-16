import type { DbClient } from "../db/pool.js";
import { withTransaction } from "../db.js";
import { uuid } from "../lib/ids.js";
import { hub } from "../ws/hub.js";
import { toDateKey } from "../lib/dates.js";
import { loadTripTravelDates } from "../lib/tripTravelDates.js";
import { safeJSON } from "./mapper.js";

type CalendarEventRow = {
  id: string;
  date: string;
  position: number;
  lines_json: unknown;
};

type RouteLegRow = {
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
};

function dayNumberFromTripStart(startDate: string, eventDate: string): number {
  const start = new Date(`${toDateKey(startDate)}T12:00:00`);
  const event = new Date(`${toDateKey(eventDate)}T12:00:00`);
  const diffDays = Math.round((event.getTime() - start.getTime()) / (24 * 60 * 60 * 1000));
  return Math.max(1, diffDays + 1);
}

function parseEventTime(linesJson: unknown): string {
  const lines = safeJSON<Array<{ fallback?: string }>>(linesJson, []);
  const match = lines[0]?.fallback?.match(/(\d{1,2}:\d{2})/);
  return match?.[1] ?? "10:00";
}

function stopIdFromCalendarEventId(eventId: string, tripId: string): string | null {
  const scopedPrefix = `cal-stop-${tripId}-`;
  if (eventId.startsWith(scopedPrefix)) return eventId.slice(scopedPrefix.length);
  if (eventId.startsWith("cal-stop-")) return eventId.slice("cal-stop-".length);
  return null;
}

/** Apply calendar chronology back to route_stops, route_legs, and location selections. */
export async function syncRouteFromCalendarInTx(
  client: DbClient,
  tripId: string,
  userId: string
): Promise<boolean> {
  const travelDates = await loadTripTravelDates(client, tripId);
  if (!travelDates) return false;
  const tripStartDate = travelDates.startDate;

  const eventsRes = await client.query<CalendarEventRow>(
    `SELECT id, date::text AS date, position, lines_json
     FROM calendar_events
     WHERE trip_id = $1
     ORDER BY date ASC, position ASC`,
    [tripId]
  );

  const stopOrder: Array<{ stopId: string; day: number; time: string }> = [];
  for (const event of eventsRes.rows) {
    const stopId = stopIdFromCalendarEventId(event.id, tripId);
    if (!stopId) continue;
    stopOrder.push({
      stopId,
      day: dayNumberFromTripStart(tripStartDate, toDateKey(event.date)),
      time: parseEventTime(event.lines_json),
    });
  }

  if (stopOrder.length === 0) return false;

  const existingStops = await client.query<{ id: string }>(
    "SELECT id FROM route_stops WHERE trip_id = $1",
    [tripId]
  );
  const existingIds = new Set(existingStops.rows.map((s) => s.id));
  const validStops = stopOrder.filter((s) => existingIds.has(s.stopId));
  if (validStops.length === 0) return false;

  const oldLegs = await client.query<RouteLegRow>(
    `SELECT id, from_stop_id, to_stop_id, mode, duration, distance, via, segments_json, booked_booking_id, position
     FROM route_legs WHERE trip_id = $1 ORDER BY position ASC`,
    [tripId]
  );
  const legByPair = new Map<string, RouteLegRow>();
  for (const leg of oldLegs.rows) {
    legByPair.set(`${leg.from_stop_id}:${leg.to_stop_id}`, leg);
  }

  for (const [position, stop] of validStops.entries()) {
    await client.query(
      `UPDATE route_stops
       SET day = $1, time = $2, position = $3, show_start = $4
       WHERE id = $5 AND trip_id = $6`,
      [stop.day, stop.time, position, position === 0, stop.stopId, tripId]
    );
  }

  await client.query("DELETE FROM route_legs WHERE trip_id = $1", [tripId]);

  const orderedIds = validStops.map((s) => s.stopId);
  for (let i = 0; i < orderedIds.length - 1; i += 1) {
    const fromId = orderedIds[i]!;
    const toId = orderedIds[i + 1]!;
    const prev = legByPair.get(`${fromId}:${toId}`) ?? oldLegs.rows[i] ?? null;

    await client.query(
      `INSERT INTO route_legs (
         id, trip_id, from_stop_id, to_stop_id, mode, duration, distance, via, segments_json, booked_booking_id, position
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb, $10, $11)`,
      [
        uuid(),
        tripId,
        fromId,
        toId,
        prev?.mode ?? "drive",
        prev?.duration ?? "—",
        prev?.distance ?? "—",
        prev?.via ?? null,
        prev?.segments_json ? JSON.stringify(prev.segments_json) : null,
        prev?.booked_booking_id ?? null,
        i,
      ]
    );
  }

  await syncLocationSelectionsFromRouteStops(client, tripId, userId, orderedIds);
  return true;
}

async function syncLocationSelectionsFromRouteStops(
  client: DbClient,
  tripId: string,
  userId: string,
  orderedStopIds: string[]
): Promise<void> {
  const stops = await client.query<{
    id: string;
    lat: string;
    lng: string;
    name: string;
    description: string;
  }>(
    `SELECT id, lat, lng, name, description
     FROM route_stops WHERE trip_id = $1 AND id = ANY($2::text[])`,
    [tripId, orderedStopIds]
  );
  const stopById = new Map(stops.rows.map((s) => [s.id, s]));

  const catalog = await client.query<{
    id: string;
    lat: string;
    lng: string;
    name: string;
    description: string;
  }>(
    `SELECT id, lat, lng, name, description FROM location_catalog
     WHERE is_active = true
        OR id IN (SELECT catalog_location_id FROM trip_location_selections WHERE trip_id = $1)`,
    [tripId]
  );

  const existingSelections = await client.query<{
    catalog_location_id: string;
    lat: string;
    lng: string;
    name: string;
    description: string;
  }>(
    `SELECT catalog_location_id, lat, lng, name, description
     FROM trip_location_selections WHERE trip_id = $1`,
    [tripId]
  );
  const existingById = new Map(
    existingSelections.rows.map((row) => [row.catalog_location_id, row])
  );

  const catalogIds: string[] = [];
  for (const stopId of orderedStopIds) {
    const stop = stopById.get(stopId);
    if (!stop) continue;
    const lat = Number(stop.lat);
    const lng = Number(stop.lng);
    const match = catalog.rows.find(
      (c) => Math.abs(Number(c.lat) - lat) < 0.02 && Math.abs(Number(c.lng) - lng) < 0.02
    );
    if (match) catalogIds.push(match.id);
  }

  if (catalogIds.length === 0) return;

  const matched = new Set(catalogIds);
  const preserved = existingSelections.rows
    .map((row) => row.catalog_location_id)
    .filter((id) => !matched.has(id));
  const finalIds = [...catalogIds, ...preserved];

  await client.query("DELETE FROM trip_location_selections WHERE trip_id = $1", [tripId]);
  for (const locId of finalIds) {
    const fromCatalog = catalog.rows.find((c) => c.id === locId);
    const fromExisting = existingById.get(locId);
    const row = fromCatalog ?? fromExisting;
    if (!row) continue;
    await client.query(
      `INSERT INTO trip_location_selections (trip_id, catalog_location_id, added_by, lat, lng, name, description)
       VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [tripId, locId, userId, row.lat, row.lng, row.name, row.description]
    );
  }
}

export async function syncRouteFromCalendar(tripId: string, userId: string): Promise<boolean> {
  let updated = false;
  await withTransaction(async (client) => {
    updated = await syncRouteFromCalendarInTx(client, tripId, userId);
  });
  if (updated) {
    hub.broadcast(tripId, { type: "route_updated" });
    hub.broadcast(tripId, { type: "calendar_updated" });
  }
  return updated;
}
