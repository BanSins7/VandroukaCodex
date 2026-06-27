import type { Trip } from "@/store/tripsStore";
import { useTripsStore } from "@/store/tripsStore";
import { useAuthStore } from "@/store/authStore";
import { api } from "@/lib/apiClient";
import { getMockTripTemplate, resolveWorkspaceMode, seedTripWorkspaceMock, MOCK_GROUP_TRIP_ID, MOCK_SOLO_TRIP_ID } from "@/mocks/tripWorkspaceMock";

const promotedLocalTripIds = new Set<string>();

/** Logged-in users: register a local-only trip on the server under the same ID
 *  so chat/tasks/route can persist. No-op for guests / already-synced trips. */
function promoteLocalTripToServer(tripId: string, name: string, description: string) {
  if (promotedLocalTripIds.has(tripId)) return;
  const auth = useAuthStore.getState();
  if (!auth.isAuthenticated || auth.isGuest) return;
  if (tripId === MOCK_GROUP_TRIP_ID || tripId === MOCK_SOLO_TRIP_ID) return;
  promotedLocalTripIds.add(tripId);
  api
    .post(`/trips`, { id: tripId, name, description })
    .catch((err) => {
      promotedLocalTripIds.delete(tripId);
      console.warn("[trip] promote to server failed:", err);
    });
}

/** Idempotent: ensure trip exists in store (safe before/after persist hydration). */
export function ensureTripWorkspaceTripInStore(tripId: string): void {
  const { getTripById, updateTrip, setActiveTrip } = useTripsStore.getState();
  setActiveTrip(tripId);

  const existing = getTripById(tripId);
  const mode = resolveWorkspaceMode(tripId, existing?.workspaceMode);

  if (!existing) {
    const template = getMockTripTemplate(tripId, mode);
    const now = new Date().toISOString();
    const newTrip: Trip = {
      id: tripId,
      name: template.name ?? "Новая поездка",
      description: template.description ?? "",
      createdAt: now,
      updatedAt: now,
      aiMessages: [],
      route: template.route ?? null,
      groupMessages: template.groupMessages ?? [],
      routePoints: [],
      totalBudget: template.totalBudget ?? 0,
      bookings: [],
      participantIds: (template.members ?? []).map((m) => m.id),
      members: template.members ?? [],
      pendingInvites: [],
      tasks: [],
      liveLocations: [],
      activityVotes: {},
      itinerary: {},
      startDate: template.startDate,
      endDate: template.endDate,
      workspaceMode: mode,
    };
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

  const isMockTrip = tripId === MOCK_GROUP_TRIP_ID || tripId === MOCK_SOLO_TRIP_ID;
  const template = getMockTripTemplate(tripId, mode);
  const templateMessageCount = template.groupMessages?.length ?? 0;

  if (isMockTrip && templateMessageCount > 0 && existing.groupMessages.length < templateMessageCount) {
    useTripsStore.setState((state) => ({
      trips: state.trips.map((t) =>
        t.id === tripId
          ? {
              ...t,
              ...template,
              id: tripId,
              groupMessages: template.groupMessages ?? [],
              members: template.members ?? [],
              workspaceMode: mode,
            }
          : t
      ),
      activeTrip: tripId,
    }));
    return;
  }

  if (isMockTrip && existing.groupMessages.length === 0) {
    useTripsStore.setState((state) => ({
      trips: state.trips.map((t) =>
        t.id === tripId
          ? {
              ...t,
              ...template,
              id: tripId,
              groupMessages: template.groupMessages ?? [],
              members: template.members ?? [],
              workspaceMode: mode,
            }
          : t
      ),
      activeTrip: tripId,
    }));
    return;
  }

  seedTripWorkspaceMock(tripId, updateTrip, () => getTripById(tripId));
  // Если поездка живёт только локально (нет ownerId с сервера) — попробуем
  // зарегистрировать её на сервере у текущего юзера. POST идемпотентен (см. server).
  if (!existing.ownerId) {
    promoteLocalTripToServer(tripId, existing.name, existing.description);
  }
}
