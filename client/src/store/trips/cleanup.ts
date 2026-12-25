/** Leftovers of unfinished trips and of deleted accounts. */
import { api } from "../../lib/apiClient";
import { isUnfinishedTripShell } from "../../lib/tripList";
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

export async function deleteTripsRemote(tripIds: string[]): Promise<void> {
  if (getIsGuest() || tripIds.length === 0) return;
  await Promise.all(
    tripIds.map((id) =>
      api.delete(`/trips/${id}`).catch((err) => {
        console.warn("[trips] delete failed:", id, err);
      }),
    ),
  );
}
