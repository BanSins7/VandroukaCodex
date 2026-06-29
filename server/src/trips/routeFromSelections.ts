import type { DbClient } from "../db/pool.js";
import { query, withTransaction } from "../db.js";
import { uuid } from "../lib/ids.js";
import { hub } from "../ws/hub.js";
import { rebuildCalendarFromRouteInTx } from "./calendarFromRoute.js";
import {
  ensureTripTravelDatesInTx,
  stopDayAndTime,
  tripDurationDays,
} from "../lib/tripTravelDates.js";

type SelectedRow = {
  catalog_location_id: string;
  lat: string;
  lng: string;
  name: string;
  description: string;
  image: string | null;
};

type TransportBookingRow = {
  id: string;
  title: string;
  transport_mode: string | null;
  offer_id: string | null;
};

function legModeForBooking(mode: string | null): string {
  if (mode === "bus" || mode === "train" || mode === "flight" || mode === "walk") return mode;
  return "drive";
}

/** Re-attach confirmed transport bookings to rebuilt legs when possible. */
async function attachBookingsToLegs(client: DbClient, tripId: string): Promise<void> {
  const bookings = await client.query<TransportBookingRow>(
    `SELECT id, title, transport_mode, offer_id
     FROM trip_bookings
     WHERE trip_id = $1 AND status = 'confirmed' AND type IN ('ticket', 'transfer')
     ORDER BY created_at ASC`,
    [tripId]
  );
  if (bookings.rows.length === 0) return;

  const legs = await client.query<{
    id: string;
    from_stop_id: string;
    to_stop_id: string;
    position: number;
    booked_booking_id: string | null;
  }>(
    `SELECT id, from_stop_id, to_stop_id, position, booked_booking_id
     FROM route_legs WHERE trip_id = $1 ORDER BY position ASC`,
    [tripId]
  );

  const stops = await client.query<{ id: string; name: string }>(
    "SELECT id, name FROM route_stops WHERE trip_id = $1",
    [tripId]
  );
  const stopName = new Map(stops.rows.map((s) => [s.id, s.name.toLowerCase()]));

  const usedBookingIds = new Set<string>();

  for (const leg of legs.rows) {
    if (leg.booked_booking_id) continue;
    const fromName = stopName.get(leg.from_stop_id) ?? "";
    const toName = stopName.get(leg.to_stop_id) ?? "";

    const match = bookings.rows.find((booking) => {
      if (usedBookingIds.has(booking.id)) return false;
      const title = booking.title.toLowerCase();
      const fromToken = fromName.split(/\s+/)[0] ?? "";
      const toToken = toName.split(/\s+/)[0] ?? "";
      if (fromToken.length < 3 || toToken.length < 3) return false;
      return title.includes(fromToken) && title.includes(toToken);
    });

    if (!match) continue;
    usedBookingIds.add(match.id);
    await client.query(
      `UPDATE route_legs
       SET mode = $1, booked_booking_id = $2
       WHERE id = $3`,
      [legModeForBooking(match.transport_mode), match.id, leg.id]
    );
  }
}

async function loadSelectedLocations(tripId: string): Promise<SelectedRow[]> {
  return query<SelectedRow>(
    `SELECT tls.catalog_location_id,
            COALESCE(lc.lat, tls.lat) AS lat,
            COALESCE(lc.lng, tls.lng) AS lng,
            COALESCE(NULLIF(lc.name_ru, ''), NULLIF(lc.name, ''), tls.name) AS name,
            COALESCE(lc.description, tls.description) AS description,
            lc.image
     FROM trip_location_selections tls
     LEFT JOIN location_catalog lc ON lc.id = tls.catalog_location_id
     WHERE tls.trip_id = $1
     ORDER BY tls.created_at ASC`,
    [tripId]
  );
}

/** Rebuild route_stops / route_legs from trip_location_selections (UUID ids, no cross-trip collisions). */
export async function rebuildRouteFromLocationSelections(tripId: string): Promise<boolean> {
  const selected = await loadSelectedLocations(tripId);

  await withTransaction(async (client) => {
    await client.query("DELETE FROM route_legs WHERE trip_id = $1", [tripId]);
    await client.query("DELETE FROM route_stops WHERE trip_id = $1", [tripId]);

    if (selected.length === 0) return;

    const travelDates = await ensureTripTravelDatesInTx(client, tripId);
    const tripDays = travelDates
      ? tripDurationDays(travelDates.startDate, travelDates.endDate)
      : 3;

    const stopIds: string[] = [];

    for (const [index, row] of selected.entries()) {
      const stopId = uuid();
      stopIds.push(stopId);
      const { day, time } = stopDayAndTime(index, selected.length, tripDays);

      await client.query(
        `INSERT INTO route_stops (
           id, trip_id, day, time, name, description, lat, lng, image, tags_json, show_start, position
         ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, '[]'::jsonb, $10, $11)`,
        [
          stopId,
          tripId,
          day,
          time,
          row.name,
          row.description,
          row.lat,
          row.lng,
          row.image,
          index === 0,
          index,
        ]
      );
    }

    for (let i = 0; i < stopIds.length - 1; i += 1) {
      await client.query(
        `INSERT INTO route_legs (
           id, trip_id, from_stop_id, to_stop_id, mode, duration, distance, via, booked_booking_id, position
         ) VALUES ($1, $2, $3, $4, 'drive', '—', '—', NULL, NULL, $5)`,
        [uuid(), tripId, stopIds[i]!, stopIds[i + 1]!, i]
      );
    }

    await attachBookingsToLegs(client, tripId);
    await rebuildCalendarFromRouteInTx(client, tripId);
  });

  hub.broadcast(tripId, { type: "route_updated" });
  hub.broadcast(tripId, { type: "calendar_updated" });
  return selected.length > 0;
}

export async function rebuildRouteFromLocationSelectionsInTx(
  client: DbClient,
  tripId: string
): Promise<void> {
  const selected = await client.query<SelectedRow>(
    `SELECT tls.catalog_location_id,
            COALESCE(lc.lat, tls.lat) AS lat,
            COALESCE(lc.lng, tls.lng) AS lng,
            COALESCE(NULLIF(lc.name_ru, ''), NULLIF(lc.name, ''), tls.name) AS name,
            COALESCE(lc.description, tls.description) AS description,
            lc.image
     FROM trip_location_selections tls
     LEFT JOIN location_catalog lc ON lc.id = tls.catalog_location_id
     WHERE tls.trip_id = $1
     ORDER BY tls.created_at ASC`,
    [tripId]
  );

  await client.query("DELETE FROM route_legs WHERE trip_id = $1", [tripId]);
  await client.query("DELETE FROM route_stops WHERE trip_id = $1", [tripId]);

  const rows = selected.rows;
  if (rows.length === 0) return;

  const travelDates = await ensureTripTravelDatesInTx(client, tripId);
  const tripDays = travelDates
    ? tripDurationDays(travelDates.startDate, travelDates.endDate)
    : 3;

  const stopIds: string[] = [];

  for (const [index, row] of rows.entries()) {
    const stopId = uuid();
    stopIds.push(stopId);
    const { day, time } = stopDayAndTime(index, rows.length, tripDays);

    await client.query(
      `INSERT INTO route_stops (
         id, trip_id, day, time, name, description, lat, lng, image, tags_json, show_start, position
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, '[]'::jsonb, $10, $11)`,
      [
        stopId,
        tripId,
        day,
        time,
        row.name,
        row.description,
        row.lat,
        row.lng,
        row.image,
        index === 0,
        index,
      ]
    );
  }

  for (let i = 0; i < stopIds.length - 1; i += 1) {
    await client.query(
      `INSERT INTO route_legs (
         id, trip_id, from_stop_id, to_stop_id, mode, duration, distance, via, booked_booking_id, position
       ) VALUES ($1, $2, $3, $4, 'drive', '—', '—', NULL, NULL, $5)`,
      [uuid(), tripId, stopIds[i]!, stopIds[i + 1]!, i]
    );
  }

  await attachBookingsToLegs(client, tripId);
  await rebuildCalendarFromRouteInTx(client, tripId);
}
