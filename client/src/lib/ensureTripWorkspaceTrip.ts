import type { Trip } from "@/store/tripsStore";
import { useTripsStore } from "@/store/tripsStore";
import { useAuthStore } from "@/store/authStore";
import { api } from "@/lib/apiClient";
import { DEFAULT_TRIP_CREATION_STATE } from "@/types/tripCreationState";
import { sanitizeTripMembers } from "@/lib/tripMembers";

const promotedLocalTripIds = new Set<string>();
const promotePromises = new Map<string, Promise<void>>();

/** Await server registration before persisting route/locations. */
export async function ensureTripOnServer(tripId: string): Promise<void> {
  const auth = useAuthStore.getState();
  if (!auth.isAuthenticated || auth.isGuest) return;

  const trip = useTripsStore.getState().getTripById(tripId);
  if (trip?.ownerId) return;

  const inFlight = promotePromises.get(tripId);
  if (inFlight) return inFlight;

  const promise = (async () => {
    promotedLocalTripIds.add(tripId);
    try {
      try {
        await useTripsStore.getState().syncTrip(tripId);
        const synced = useTripsStore.getState().getTripById(tripId);
        if (synced?.ownerId) return;
      } catch {
        // fall through to create
      }

      await api.post(`/trips`, {
        id: tripId,
        name: trip?.name ?? "Новая поездка",
        description: trip?.description ?? "",
      });
      await useTripsStore.getState().syncTrip(tripId);
    } catch (err) {
      promotedLocalTripIds.delete(tripId);
      throw err;
    }
  })();

  promotePromises.set(tripId, promise);
  try {
    await promise;
  } finally {
    promotePromises.delete(tripId);
  }
}

function promoteLocalTripToServer(tripId: string, name: string, description: string) {
  if (promotedLocalTripIds.has(tripId)) return;
  const auth = useAuthStore.getState();
  if (!auth.isAuthenticated || auth.isGuest) return;
  promotedLocalTripIds.add(tripId);
  api
    .post(`/trips`, { id: tripId, name, description })
    .catch((err) => {
      promotedLocalTripIds.delete(tripId);
      console.warn("[trip] promote to server failed:", err);
    });
}

function createLocalTrip(tripId: string, existing?: Trip | null): Trip {
  const now = new Date().toISOString();
  return {
    id: tripId,
    name: existing?.name ?? "Новая поездка",
    description: existing?.description ?? "",
    createdAt: existing?.createdAt ?? now,
    updatedAt: now,
    aiMessages: existing?.aiMessages ?? [],
    route: existing?.route ?? null,
    groupMessages: existing?.groupMessages ?? [],
    routePoints: existing?.routePoints ?? [],
    totalBudget: existing?.totalBudget ?? 0,
    bookings: existing?.bookings ?? [],
    participantIds: existing?.ownerId ? (existing.participantIds ?? []) : [],
    members: existing?.ownerId ? sanitizeTripMembers(existing.members ?? []) : [],
    pendingInvites: existing?.pendingInvites ?? [],
    tasks: existing?.tasks ?? [],
    liveLocations: existing?.liveLocations ?? [],
    activityVotes: existing?.activityVotes ?? {},
    itinerary: existing?.itinerary ?? {},
    startDate: existing?.startDate,
    endDate: existing?.endDate,
    workspaceMode: existing?.workspaceMode ?? "solo",
    creationState: existing?.creationState ?? { ...DEFAULT_TRIP_CREATION_STATE },
  };
}

/** Idempotent: ensure trip exists in store (safe before/after persist hydration). */
export function ensureTripWorkspaceTripInStore(tripId: string): void {
  const { getTripById, setActiveTrip } = useTripsStore.getState();
  setActiveTrip(tripId);

  const existing = getTripById(tripId);

  if (!existing) {
    const newTrip = createLocalTrip(tripId);
    useTripsStore.setState((state) => {
      const idx = state.trips.findIndex((t) => t.id === tripId);
      if (idx >= 0) {
        const trips = [...state.trips];
        trips[idx] = { ...trips[idx], ...newTrip };
        return { trips, activeTrip: tripId };
      }
      return { trips: [...state.trips, newTrip], activeTrip: tripId };
    });
    promoteLocalTripToServer(tripId, newTrip.name, newTrip.description);
    return;
  }

  if (!existing.ownerId) {
    promoteLocalTripToServer(tripId, existing.name, existing.description);
  }
}
