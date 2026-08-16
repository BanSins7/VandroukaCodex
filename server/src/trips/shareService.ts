import { createHash, randomBytes } from "node:crypto";
import { query, queryOne } from "../db.js";
import { uuid } from "../lib/ids.js";

const SHARE_TTL_DAYS = 30;

function hashShareToken(value: string): string {
  return createHash("sha256").update(value, "utf8").digest("hex");
}

function shareUrl(token: string): string {
  const origin = (process.env.PUBLIC_APP_URL ?? process.env.FRONTEND_URL ?? "http://localhost:3000").replace(/\/$/, "");
  return `${origin}/shared-trip/${encodeURIComponent(token)}`;
}

export async function createTripReadonlyShareLink(tripId: string, actorId: string) {
  const rawToken = randomBytes(32).toString("base64url");
  const id = uuid();
  const expiresAt = new Date(Date.now() + SHARE_TTL_DAYS * 24 * 60 * 60 * 1000);

  await query(
    `INSERT INTO trip_readonly_share_links (id, trip_id, token_hash, created_by, expires_at)
     VALUES ($1, $2, $3, $4, $5)`,
    [id, tripId, hashShareToken(rawToken), actorId, expiresAt.toISOString()]
  );

  return {
    id,
    url: shareUrl(rawToken),
    expiresAt: expiresAt.toISOString(),
  };
}

type SharedLinkRow = {
  id: string;
  trip_id: string;
  expires_at: string;
};

export async function loadReadonlyTripShare(rawToken: string) {
  const token = rawToken.trim();
  if (!token || token.length > 256) return null;

  const link = await queryOne<SharedLinkRow>(
    `SELECT id, trip_id, expires_at
     FROM trip_readonly_share_links
     WHERE token_hash = $1
       AND revoked_at IS NULL
       AND expires_at > now()`,
    [hashShareToken(token)]
  );
  if (!link) return null;

  const trip = await queryOne<{
    id: string;
    name: string;
    description: string;
    start_date: string | null;
    end_date: string | null;
    updated_at: string;
  }>(
    `SELECT id, name, description, start_date, end_date, updated_at
     FROM trips WHERE id = $1`,
    [link.trip_id]
  );
  if (!trip) return null;

  const [stops, legs, calendar] = await Promise.all([
    query<{
      id: string;
      day: number;
      time: string;
      name: string;
      description: string;
      lat: string;
      lng: string;
      stop_type: string;
      city: string | null;
      region: string | null;
      estimated_duration_minutes: number | null;
      position: number;
    }>(
      `SELECT id, day, time, name, description, lat, lng, stop_type, city, region,
              estimated_duration_minutes, position
       FROM route_stops
       WHERE trip_id = $1
       ORDER BY position ASC, day ASC, time ASC`,
      [link.trip_id]
    ),
    query<{
      from_stop_id: string;
      to_stop_id: string;
      mode: string;
      duration: string;
      distance: string;
      via: string | null;
      position: number;
    }>(
      `SELECT from_stop_id, to_stop_id, mode, duration, distance, via, position
       FROM route_legs
       WHERE trip_id = $1
       ORDER BY position ASC`,
      [link.trip_id]
    ),
    query<{
      date: string;
      type: string;
      title: string;
      start_time: string | null;
      position: number;
    }>(
      `SELECT date::text, type, title, start_time::text, position
       FROM calendar_events
       WHERE trip_id = $1
       ORDER BY date ASC, position ASC`,
      [link.trip_id]
    ),
  ]);

  await query(
    `UPDATE trip_readonly_share_links SET last_accessed_at = now() WHERE id = $1`,
    [link.id]
  );

  return {
    readOnly: true as const,
    expiresAt: link.expires_at,
    trip: {
      id: trip.id,
      name: trip.name,
      description: trip.description,
      startDate: trip.start_date,
      endDate: trip.end_date,
      updatedAt: trip.updated_at,
    },
    route: {
      stops: stops.map((stop) => ({
        id: stop.id,
        day: stop.day,
        time: stop.time,
        name: stop.name,
        description: stop.description,
        coordinates: [Number(stop.lat), Number(stop.lng)] as [number, number],
        type: stop.stop_type,
        city: stop.city,
        region: stop.region,
        estimatedDurationMinutes: stop.estimated_duration_minutes,
      })),
      legs: legs.map((leg) => ({
        fromStopId: leg.from_stop_id,
        toStopId: leg.to_stop_id,
        mode: leg.mode,
        duration: leg.duration,
        distance: leg.distance,
        via: leg.via,
      })),
    },
    calendar: calendar.map((event) => ({
      date: event.date,
      type: event.type,
      title: event.title,
      time: event.start_time ? event.start_time.slice(0, 5) : null,
    })),
  };
}
