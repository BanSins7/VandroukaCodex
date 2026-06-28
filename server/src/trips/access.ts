import { queryOne } from "../db.js";
import type { TripPermissions, TripRow } from "../db/types.js";

export async function isTripMember(tripId: string, userId: string): Promise<boolean> {
  const row = await queryOne<{ ok: number }>(
    `SELECT 1 AS ok FROM trips t
     LEFT JOIN trip_members tm ON tm.trip_id = t.id AND tm.user_id = $2
     WHERE t.id = $1 AND (t.owner_id = $2 OR tm.user_id IS NOT NULL)`,
    [tripId, userId]
  );
  return !!row;
}

export async function getUserTrip(
  tripId: string,
  userId: string
): Promise<TripRow | undefined> {
  return queryOne<TripRow>(
    `SELECT t.* FROM trips t
     LEFT JOIN trip_members tm ON tm.trip_id = t.id AND tm.user_id = $2
     WHERE t.id = $1 AND (t.owner_id = $2 OR tm.user_id IS NOT NULL)`,
    [tripId, userId]
  );
}

export async function getMemberRole(
  tripId: string,
  userId: string
): Promise<"organizer" | "member" | null> {
  const trip = await queryOne<{ owner_id: string }>(
    "SELECT owner_id FROM trips WHERE id = $1",
    [tripId]
  );
  if (!trip) return null;
  if (trip.owner_id === userId) return "organizer";
  const member = await queryOne<{ role: string }>(
    "SELECT role FROM trip_members WHERE trip_id = $1 AND user_id = $2",
    [tripId, userId]
  );
  if (!member) return null;
  return member.role === "organizer" ? "organizer" : "member";
}

export function tripPermissions(
  trip: TripRow,
  userId: string,
  role: "organizer" | "member"
): TripPermissions {
  const isOwner = trip.owner_id === userId;
  return {
    role,
    can_edit: true,
    can_invite: role === "organizer" || isOwner,
    can_delete: isOwner,
  };
}

export async function assertTripMember(
  tripId: string,
  userId: string
): Promise<{ trip: TripRow; role: "organizer" | "member" } | null> {
  const trip = await getUserTrip(tripId, userId);
  if (!trip) return null;
  const role = (await getMemberRole(tripId, userId)) ?? "member";
  return { trip, role };
}
