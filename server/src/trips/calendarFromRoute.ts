import type { DbClient } from "../db/pool.js";
import { query, queryOne, withTransaction } from "../db.js";
import { hub } from "../ws/hub.js";
import {
  calendarDateFromTripDay,
  chronologySortKey,
  parseTimeMinutes,
  toDateKey,
} from "../lib/dates.js";
import { loadTripTravelDates } from "../lib/tripTravelDates.js";
import { catalogPhotoPublicPath } from "../catalog/photos.js";

type RouteStopRow = {
  id: string;
  day: number;
  time: string;
  name: string;
  description: string;
  image: string | null;
  position: number;
  stop_type: string;
  place_id: string | null;
  has_stored_photo: boolean;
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

type BookingRow = {
  id: string;
  type: string;
  title: string;
  description: string | null;
  transport_mode: string | null;
  details_json: unknown;
};

type TimelineEntry = {
  sortKey: number;
  date: string;
  id: string;
  type: "flight" | "hotel" | "activity";
  title: string;
  tagKey: string | null;
  tag: string;
  lines: Array<{ key: string; fallback: string }>;
  startTime: string;
  image: string | null;
  booking_id: string | null;
};


function formatTimeMinutes(totalMinutes: number): string {
  const normalized = ((totalMinutes % (24 * 60)) + (24 * 60)) % (24 * 60);
  const hours = Math.floor(normalized / 60);
  const minutes = normalized % 60;
  return `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}`;
}

function legModeLabel(mode: string): string {
  switch (mode) {
    case "bus":
      return "Автобус";
    case "train":
      return "Поезд";
    case "flight":
      return "Самолёт";
    case "walk":
      return "Пешком";
    default:
      return "Транспорт";
  }
}

function legEventType(mode: string): "flight" | "activity" {
  return mode === "flight" ? "flight" : "activity";
}

function bookingEventType(
  type: string,
  transportMode: string | null
): "flight" | "hotel" | "activity" {
  if (type === "hotel") return "hotel";
  if (transportMode === "flight") return "flight";
  return "activity";
}

function bookingTag(type: "flight" | "hotel" | "activity", transportMode: string | null): string {
  if (type === "flight") return "Рейс";
  if (type === "hotel") return "Отель";
  if (transportMode === "bus") return "Автобус";
  if (transportMode === "train") return "Поезд";
  return "Транспорт";
}

function stopEventType(stopType: string): "hotel" | "activity" {
  return stopType === "accommodation" ? "hotel" : "activity";
}

function stopTag(stop: RouteStopRow): { key: string; fallback: string } {
  if (stop.stop_type === "accommodation") {
    return { key: "tripWorkspace.calendar.tags.hotel", fallback: "Hotel" };
  }
  if (stop.stop_type === "restaurant") {
    const lower = stop.name.toLowerCase();
    if (lower.includes("breakfast")) {
      return { key: "tripWorkspace.calendar.tags.breakfast", fallback: "Breakfast" };
    }
    if (lower.includes("lunch")) {
      return { key: "tripWorkspace.calendar.tags.lunch", fallback: "Lunch" };
    }
    if (lower.includes("dinner")) {
      return { key: "tripWorkspace.calendar.tags.dinner", fallback: "Dinner" };
    }
    return { key: "tripWorkspace.calendar.tags.restaurant", fallback: "Restaurant" };
  }
  return { key: "tripWorkspace.calendar.tags.activity", fallback: "Activity" };
}

function parseBookingDetails(details: unknown): Record<string, unknown> {
  if (!details || typeof details !== "object") return {};
  return details as Record<string, unknown>;
}

function bookingChronology(
  booking: BookingRow,
  tripStartDate: string
): { date: string; timeMinutes: number } {
  const details = parseBookingDetails(booking.details_json);
  const departDate =
    typeof details.departDate === "string"
      ? toDateKey(details.departDate)
      : typeof details.date === "string"
        ? toDateKey(details.date)
        : tripStartDate;

  const departTime =
    typeof details.departTime === "string"
      ? details.departTime
      : typeof details.depart === "string"
        ? details.depart
        : null;

  if (departTime) {
    const fromDescription = booking.description?.match(/(\d{1,2}:\d{2})/);
    return {
      date: departDate || tripStartDate,
      timeMinutes: parseTimeMinutes(departTime ?? fromDescription?.[1] ?? "08:00"),
    };
  }

  const fromDescription = booking.description?.match(/(\d{1,2}:\d{2})/);
  return {
    date: departDate || tripStartDate,
    timeMinutes: parseTimeMinutes(fromDescription?.[1] ?? "08:00"),
  };
}

/** Replace trip calendar with chronological events from user route stops and confirmed bookings. */
export async function rebuildCalendarFromRouteInTx(
  client: DbClient,
  tripId: string
): Promise<void> {
  const travelDates = await loadTripTravelDates(client, tripId);
  if (!travelDates) return;

  const tripStartDate = travelDates.startDate;

  // Preserve manual events (cal-manual-*) — only delete route-derived events
  // so that user-added notes/activities don't get wiped when the route is saved.
  // local-route-* events are a client-side fallback that duplicates the route;
  // they must be deleted here to avoid duplicates with the rebuilt cal-stop-*.
  await client.query(
    `DELETE FROM calendar_events
     WHERE trip_id = $1
       AND (id LIKE 'cal-stop-%' OR id LIKE 'cal-leg-%' OR id LIKE 'cal-booking-%' OR id LIKE 'local-route-%')`,
    [tripId]
  );
  await client.query("DELETE FROM calendar_day_meta WHERE trip_id = $1", [tripId]);

  const stopsRes = await client.query<RouteStopRow>(
    `SELECT rs.id, rs.day, rs.time, rs.name, rs.description, rs.image, rs.position, rs.stop_type,
            rs.place_id, (lcp.catalog_id IS NOT NULL) AS has_stored_photo
     FROM route_stops rs
     LEFT JOIN location_catalog_photos lcp ON lcp.catalog_id = rs.place_id
     WHERE rs.trip_id = $1
     ORDER BY rs.position ASC, rs.day ASC, rs.time ASC`,
    [tripId]
  );

  const lastVisibleRouteDay = stopsRes.rows
    .filter((stop) => stop.stop_type !== "free-day")
    .reduce((max, stop) => Math.max(max, Math.max(1, stop.day)), 1);
  const routeEndDate = calendarDateFromTripDay(tripStartDate, lastVisibleRouteDay);
  const tripEndDate = routeEndDate > travelDates.endDate ? routeEndDate : travelDates.endDate;
  const withinTripDates = (date: string) => date >= tripStartDate && date <= tripEndDate;

  const bookingsRes = await client.query<BookingRow>(
    `SELECT id, type, title, description, transport_mode, details_json
     FROM trip_bookings
     WHERE trip_id = $1 AND status = 'confirmed'
     ORDER BY created_at ASC`,
    [tripId]
  );

  const timeline: TimelineEntry[] = [];

  for (const stop of stopsRes.rows) {
    // A free day is an absence of calendar activity, not an activity itself.
    if (stop.stop_type === "free-day") continue;
    const date = calendarDateFromTripDay(tripStartDate, stop.day);
    if (!withinTripDates(date)) continue;
    const timeMinutes = parseTimeMinutes(stop.time);
    const tag = stopTag(stop);
    timeline.push({
      sortKey: chronologySortKey(date, timeMinutes),
      date,
      id: `cal-stop-${tripId}-${stop.id}`,
      type: stopEventType(stop.stop_type),
      title: stop.name,
      tagKey: tag.key,
      tag: tag.fallback,
      startTime: formatTimeMinutes(timeMinutes),
      lines: [
        {
          key: "",
          fallback:
            stop.time +
            (stop.description ? ` • ${stop.description.slice(0, 120)}` : ""),
        },
      ],
      image:
        (stop.place_id && stop.has_stored_photo ? catalogPhotoPublicPath(stop.place_id) : null) ||
        stop.image?.trim() ||
        null,
      booking_id: null,
    });
  }

  for (const booking of bookingsRes.rows) {
    const eventType = bookingEventType(booking.type, booking.transport_mode);
    const chrono = bookingChronology(booking, tripStartDate);
    if (!withinTripDates(chrono.date)) continue;
    const lines = booking.description
      ? [{ key: "", fallback: booking.description }]
      : [];

    timeline.push({
      sortKey: chronologySortKey(chrono.date, chrono.timeMinutes),
      date: chrono.date,
      id: `cal-booking-${tripId}-${booking.id}`,
      type: eventType,
      title: booking.title,
      tagKey: null,
      tag: bookingTag(eventType, booking.transport_mode),
      lines,
      startTime: formatTimeMinutes(chrono.timeMinutes),
      image: null,
      booking_id: booking.id,
    });
  }

  timeline.sort((a, b) => a.sortKey - b.sortKey || a.id.localeCompare(b.id));

  let highlightedDate: string | null = null;

  for (const [position, entry] of timeline.entries()) {
    if (!highlightedDate) highlightedDate = entry.date;

    await client.query(
      `INSERT INTO calendar_events (
         id, trip_id, date, type, title_key, title, tag_key, tag, lines_json, image, booking_id, start_time, position
       ) VALUES ($1, $2, $3, $4, NULL, $5, $6, $7, $8::jsonb, $9, $10, $11::time, $12)`,
      [
        entry.id,
        tripId,
        entry.date,
        entry.type,
        entry.title,
        entry.tagKey,
        entry.tag,
        JSON.stringify(entry.lines),
        entry.image,
        entry.booking_id,
        entry.startTime,
        position,
      ]
    );
  }

  if (highlightedDate) {
    await client.query(
      `INSERT INTO calendar_day_meta (trip_id, date, is_highlighted, empty_state, alesya_hint_json)
       VALUES ($1, $2, true, NULL, NULL)
       ON CONFLICT (trip_id, date) DO UPDATE SET is_highlighted = true`,
      [tripId, highlightedDate]
    );
  }
}

export async function rebuildCalendarFromRoute(tripId: string): Promise<void> {
  await withTransaction(async (client) => {
    await rebuildCalendarFromRouteInTx(client, tripId);
  });
  hub.broadcast(tripId, { type: "calendar_updated" });
}

export async function ensureCalendarMatchesRoute(tripId: string): Promise<boolean> {
  const [routeRow, calendarRow] = await Promise.all([
    queryOne<{ count: number }>(
      `SELECT COUNT(*)::int AS count
       FROM route_stops
       WHERE trip_id = $1
         AND stop_type <> 'free-day'
         AND requires_user_choice = false`,
      [tripId]
    ),
    queryOne<{ count: number }>(
      `SELECT COUNT(*)::int AS count
       FROM calendar_events ce
       JOIN route_stops rs
         ON ce.id = ('cal-stop-' || $1::text || '-' || rs.id::text)
       WHERE rs.trip_id = $1
         AND rs.stop_type <> 'free-day'
         AND rs.requires_user_choice = false`,
      [tripId]
    ),
  ]);

  const routeCount = routeRow?.count ?? 0;
  const calendarCount = calendarRow?.count ?? 0;
  if (routeCount === calendarCount) return false;

  await rebuildCalendarFromRoute(tripId);
  return true;
}

/** Backfill/repair calendar for trips that already have a route. */
export async function seedCalendarsForRoutedTrips(): Promise<void> {
  const trips = await query<{ id: string }>(
    `SELECT DISTINCT t.id
     FROM trips t
     JOIN route_stops rs ON rs.trip_id = t.id`
  );

  for (const trip of trips) {
    if (!(await ensureCalendarMatchesRoute(trip.id))) continue;
    console.log(`[seed] calendar repaired from route → trip ${trip.id}`);
  }
}
