import type { DbClient } from "../db/pool.js";
import { query, withTransaction } from "../db.js";
import { uuid } from "../lib/ids.js";
import { hub } from "../ws/hub.js";
import { rebuildCalendarFromRouteInTx } from "./calendarFromRoute.js";
import { ensureTripTravelDatesInTx, tripDurationDays } from "../lib/tripTravelDates.js";
import { parseCreationState } from "./creationState.js";
import { buildEnhancedRoutePlanFromPlaces, type RoutePlaceInput } from "./routeEnhancements.js";
import { catalogPhotoPublicPath } from "../catalog/photos.js";

type SelectedRow = {
  catalog_location_id: string;
  lat: string;
  lng: string;
  name: string;
  description: string;
  image: string | null;
  has_stored_photo: boolean | null;
  city: string | null;
  region: string | null;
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

function selectedLocationsQuery(): string {
  return `SELECT tls.catalog_location_id,
                 COALESCE(lc.lat, tls.lat) AS lat,
                 COALESCE(lc.lng, tls.lng) AS lng,
                 COALESCE(NULLIF(lc.name_ru, ''), NULLIF(lc.name, ''), tls.name) AS name,
                 COALESCE(lc.description, tls.description) AS description,
                 lc.image,
                 (lcp.catalog_id IS NOT NULL) AS has_stored_photo,
                 lc.city,
                 lc.region
          FROM trip_location_selections tls
          LEFT JOIN location_catalog lc ON lc.id = tls.catalog_location_id
          LEFT JOIN location_catalog_photos lcp ON lcp.catalog_id = lc.id
          WHERE tls.trip_id = $1
          ORDER BY tls.position ASC, tls.created_at ASC, tls.selection_id ASC`;
}

async function loadSelectedLocations(tripId: string): Promise<SelectedRow[]> {
  return query<SelectedRow>(selectedLocationsQuery(), [tripId]);
}

function selectedRowsToRoutePlaces(rows: SelectedRow[]): RoutePlaceInput[] {
  return rows.map((row) => ({
    id: row.catalog_location_id,
    name: row.name,
    description: row.description,
    lat: Number(row.lat),
    lng: Number(row.lng),
    image: normalizedCatalogImage(row),
    city: row.city,
    region: row.region,
  }));
}

function normalizedCatalogImage(row: SelectedRow): string | null {
  if (row.has_stored_photo) {
    return catalogPhotoPublicPath(row.catalog_location_id);
  }

  const image = row.image?.trim();
  if (!image) return null;

  // Persist only browser-resolvable images. Plain filenames/notes from imports
  // become broken card photos, so let the UI render the text-only card instead.
  if (/^(https?:\/\/|\/|data:image\/)/i.test(image)) return image;
  return null;
}

async function travelerCountForTrip(client: DbClient, tripId: string): Promise<number> {
  const members = await client.query<{ count: string }>(
    "SELECT COUNT(*)::text AS count FROM trip_members WHERE trip_id = $1",
    [tripId]
  );
  return Math.max(1, Number(members.rows[0]?.count ?? 0));
}

async function buildAndInsertEnhancedRoute(
  client: DbClient,
  tripId: string,
  rows: SelectedRow[],
  tripDays: number,
  travelDates: { startDate: string; endDate: string } | null
): Promise<void> {
  const tripRow = await client.query<{
    total_budget: string;
    currency: string;
    creation_state_json: unknown;
  }>("SELECT total_budget, currency, creation_state_json FROM trips WHERE id = $1", [tripId]);
  const creationState = parseCreationState(tripRow.rows[0]?.creation_state_json);

  const plan = buildEnhancedRoutePlanFromPlaces(selectedRowsToRoutePlaces(rows), {
    tripDays,
    travelerCount: await travelerCountForTrip(client, tripId),
    budgetAmount: Number(tripRow.rows[0]?.total_budget ?? creationState?.budgetAmount ?? 0),
    budgetCurrency: tripRow.rows[0]?.currency ?? creationState?.budgetCurrency ?? "BYN",
    budgetAllocation: creationState?.budgetAllocation,
    startDate: travelDates?.startDate,
    endDate: travelDates?.endDate,
    preferredTransport: creationState?.transport?.preferredTransport,
  });

  const stopIdMap = new Map<string, string>();

  for (const [index, stop] of plan.stops.entries()) {
    const stopId = uuid();
    stopIdMap.set(stop.id, stopId);

    await client.query(
      `INSERT INTO route_stops (
         id, trip_id, day, time, name, description, lat, lng, image, tags_json, show_start, position,
         stop_type, place_id, city, region, source, requires_user_choice, action_url, cost_json,
         estimated_duration_minutes
       ) VALUES (
         $1, $2, $3, $4, $5, $6, $7, $8, $9, $10::jsonb, $11, $12,
         $13, $14, $15, $16, $17, $18, $19, $20::jsonb, $21
       )`,
      [
        stopId,
        tripId,
        stop.day,
        stop.time,
        stop.name,
        stop.description,
        stop.lat,
        stop.lng,
        stop.image ?? null,
        JSON.stringify(stop.tags ?? []),
        stop.showStart ?? index === 0,
        index,
        stop.type,
        stop.placeId ?? null,
        stop.city ?? null,
        stop.region ?? null,
        stop.source,
        stop.requiresUserChoice ?? false,
        stop.actionUrl ?? null,
        stop.cost ? JSON.stringify(stop.cost) : null,
        stop.estimatedDurationMinutes ?? null,
      ]
    );
  }

  for (const [index, leg] of plan.legs.entries()) {
    const fromId = stopIdMap.get(leg.fromStopId);
    const toId = stopIdMap.get(leg.toStopId);
    if (!fromId || !toId) continue;

    await client.query(
      `INSERT INTO route_legs (
         id, trip_id, from_stop_id, to_stop_id, mode, duration, distance, via, segments_json, booked_booking_id, position
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, NULL, NULL, $9)`,
      [
        uuid(),
        tripId,
        fromId,
        toId,
        leg.mode,
        leg.duration,
        leg.distance,
        leg.via ?? null,
        index,
      ]
    );
  }
}

/** Rebuild route_stops / route_legs from trip_location_selections (UUID ids, no cross-trip collisions). */
export async function rebuildRouteFromLocationSelections(tripId: string): Promise<boolean> {
  const selected = await loadSelectedLocations(tripId);

  await withTransaction(async (client) => {
    await client.query("DELETE FROM route_legs WHERE trip_id = $1", [tripId]);
    await client.query("DELETE FROM route_stops WHERE trip_id = $1", [tripId]);

    if (selected.length === 0) {
      // Clearing the final user-selected location must also clear route-derived
      // calendar rows. Otherwise deleted activities can reappear from stale
      // cal-stop/local-route records on the next calendar load.
      await rebuildCalendarFromRouteInTx(client, tripId);
      return;
    }

    const travelDates = await ensureTripTravelDatesInTx(client, tripId);
    const tripDays = travelDates
      ? tripDurationDays(travelDates.startDate, travelDates.endDate)
      : 3;

    await buildAndInsertEnhancedRoute(client, tripId, selected, tripDays, travelDates);
    await attachBookingsToLegs(client, tripId);
    await rebuildCalendarFromRouteInTx(client, tripId);
  });

  hub.broadcast(tripId, { type: "route_updated" });
  hub.broadcast(tripId, { type: "calendar_updated" });
  return selected.length > 0;
}

/** Repair trips created while route persistence was unavailable. Existing routes are untouched. */
export async function backfillMissingRoutesFromSelections(): Promise<void> {
  const creationRows = await query<{
    trip_id: string;
    owner_id: string;
    creation_state_json: unknown;
  }>(
    `SELECT t.id AS trip_id, t.owner_id, t.creation_state_json
     FROM trips t
     WHERE NOT EXISTS (SELECT 1 FROM route_stops rs WHERE rs.trip_id = t.id)
       AND jsonb_array_length(COALESCE(t.creation_state_json #> '{routePlanning,selectedRouteStops}', '[]'::jsonb)) > 0`
  );

  for (const row of creationRows) {
    const state = parseCreationState(row.creation_state_json);
    const rawStops = state?.routePlanning.selectedRouteStops ?? [];
    const locationIds = rawStops.flatMap((raw) => {
      if (!raw || typeof raw !== "object") return [];
      const placeId = (raw as Record<string, unknown>).placeId;
      return typeof placeId === "string" && placeId.trim() ? [placeId] : [];
    });
    for (const [position, locationId] of [...new Set(locationIds)].entries()) {
      await query(
        `INSERT INTO trip_location_selections (
           trip_id, catalog_location_id, added_by, lat, lng, name, description, position
         )
         SELECT $1, lc.id, $2, lc.lat, lc.lng,
                COALESCE(NULLIF(lc.name_ru, ''), lc.name), lc.description, $3
         FROM location_catalog lc
         WHERE lc.id = $4
         ON CONFLICT (trip_id, catalog_location_id) DO NOTHING`,
        [row.trip_id, row.owner_id, position, locationId]
      );
    }
  }

  const rows = await query<{ trip_id: string }>(
    `SELECT DISTINCT tls.trip_id
     FROM trip_location_selections tls
     WHERE NOT EXISTS (
       SELECT 1 FROM route_stops rs WHERE rs.trip_id = tls.trip_id
     )
     ORDER BY tls.trip_id`
  );

  let repaired = 0;
  for (const row of rows) {
    if (await rebuildRouteFromLocationSelections(row.trip_id)) repaired += 1;
  }
  if (repaired > 0) console.log(`[route] repaired ${repaired} trip(s) from saved selections`);
}

export async function rebuildRouteFromLocationSelectionsInTx(
  client: DbClient,
  tripId: string
): Promise<void> {
  const selected = await client.query<SelectedRow>(selectedLocationsQuery(), [tripId]);

  await client.query("DELETE FROM route_legs WHERE trip_id = $1", [tripId]);
  await client.query("DELETE FROM route_stops WHERE trip_id = $1", [tripId]);

  const rows = selected.rows;
  if (rows.length === 0) {
    // Keep the calendar synchronized when the last selected point is removed.
    await rebuildCalendarFromRouteInTx(client, tripId);
    return;
  }

  const travelDates = await ensureTripTravelDatesInTx(client, tripId);
  const tripDays = travelDates
    ? tripDurationDays(travelDates.startDate, travelDates.endDate)
    : 3;

  await buildAndInsertEnhancedRoute(client, tripId, rows, tripDays, travelDates);
  await attachBookingsToLegs(client, tripId);
  await rebuildCalendarFromRouteInTx(client, tripId);
}
