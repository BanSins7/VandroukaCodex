/** Leftovers of unfinished trips and of deleted accounts. */
import { api } from "../../lib/apiClient";
import { isAbandonedTripShell, isUnfinishedTripShell } from "../../lib/tripList";
import { isPhantomTripMember } from "../../lib/tripMembers";
import type { Trip, TripMember } from "../../types/trip";
import { getAuthUserId, getIsGuest } from "./session";

export async function prunePhantomMembers(tripId: string, ownerId: string | undefined, members: TripMember[]) {
  const userId = getAuthUserId();
  if (!userId || ownerId !== userId) return members;
  const phantoms = members.filter(isPhantomTripMember);
  if (!phantoms.length) return members;
  await Promise.all(
    phantoms.map((m) => api.delete(`/trips/${tripId}/members/${m.id}`).catch(() => undefined))
  );
  return members.filter((m) => !isPhantomTripMember(m));
}

export function shellTripIdsToPurge(trips: Trip[], keepTripId: string | null): string[] {
  return trips
    .filter((trip) => trip.id !== keepTripId && isUnfinishedTripShell(trip))
    .map((trip) => trip.id);
}

/** Deletes the abandoned ones among the trips that the lists have just dropped. */
export async function deleteAbandonedShells(trips: Trip[], shellIds: string[]): Promise<void> {
  if (getIsGuest()) return;
  const abandoned = trips.filter((trip) => shellIds.includes(trip.id) && isAbandonedTripShell(trip));
  await Promise.all(
    abandoned.map(({ id }) =>
      api.delete(`/trips/${id}`).catch((err) => {
        console.warn("[trips] delete failed:", id, err);
      }),
    ),
  );
}
