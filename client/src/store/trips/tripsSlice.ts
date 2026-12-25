/** The list of trips: loading, creating, updating and deleting them. */
import { ApiError, api } from "../../lib/apiClient";
import { getListedTrips } from "../../lib/tripList";
import { isPhantomTripMember } from "../../lib/tripMembers";
import { buildGuestTripSummaryMessage } from "../../lib/tripSummarySystemMessage";
import type { Trip } from "../../types/trip";
import { DEFAULT_TRIP_CREATION_STATE } from "../../types/tripCreationState";
import type { TripCreationState } from "../../types/tripCreationState";
import { deleteTripsRemote, prunePhantomMembers, shellTripIdsToPurge } from "./cleanup";
import { WELCOME_MESSAGE, mapApiMember, mapApiTrip } from "./mapping";
import { getAuthUserId, getIsGuest } from "./session";
import type { TripsSlice } from "./state";

export const createTripsSlice: TripsSlice<
  | "fetchTrips"
  | "syncTrip"
  | "setCreationState"
  | "patchCreationState"
  | "createTrip"
  | "deleteTrip"
  | "setActiveTrip"
  | "updateTrip"
  | "getTripById"
  | "clearAuthTrips"
> = (set, get) => ({
  fetchTrips: async () => {
    const isGuest = getIsGuest();
    if (isGuest) return; // гостям нечего загружать
    set({ isLoading: true });
    try {
      const apiTrips = await api.get<any[]>("/trips");
      const trips = apiTrips.map(mapApiTrip);
      // Сохраняем локальные AI-сообщения и маршруты
      set((state) => {
        const mergedServerTrips = trips.map((t) => {
          const existing = state.trips.find((e) => e.id === t.id);
          // Prefer server route (has latest memberSelections from other participants),
          // but fall back to local if server has none yet.
          const mergedRoute = t.route ?? existing?.route ?? null;
          const mergedCreationState = (() => {
            const fromServer = t.creationState;
            const fromLocal = existing?.creationState;
            if (!fromLocal) return fromServer;
            if (!fromServer) return fromLocal;
            if (fromLocal.onboardingCompleted && !fromServer.onboardingCompleted) {
              return { ...fromServer, onboardingCompleted: true };
            }
            return fromServer;
          })();
          return existing
            ? {
                ...t,
                creationState: mergedCreationState,
                aiMessages: existing.aiMessages,
                route: mergedRoute,
                groupMessages: existing.groupMessages,
                // Preserve local activityVotes so votes don't reset on refetch
                activityVotes: existing.activityVotes ?? {},
                itinerary: existing.itinerary ?? {},
              }
            : { ...t, creationState: mergedCreationState };
        });
        const serverIds = new Set(mergedServerTrips.map((t) => t.id));
        const pendingLocalTrips = state.trips.filter(
          (t) => t.ownerId && !serverIds.has(t.id),
        );
        const allTrips = [...mergedServerTrips, ...pendingLocalTrips];
        const keepTripId = state.activeTrip;
        const shellIds = shellTripIdsToPurge(allTrips, keepTripId);
        const cleanedTrips = allTrips.filter((trip) => !shellIds.includes(trip.id));
        const listedTrips = getListedTrips(cleanedTrips);
        if (shellIds.length > 0) {
          void deleteTripsRemote(shellIds);
        }
        return {
          isLoading: false,
          trips: cleanedTrips,
          activeTrip:
            keepTripId && cleanedTrips.some((t) => t.id === keepTripId)
              ? keepTripId
              : listedTrips[0]?.id ?? null,
        };
      });
      void Promise.all(
        apiTrips.map(async (raw) => {
          const rawMembers = (raw.members ?? []).map(mapApiMember);
          if (!rawMembers.some(isPhantomTripMember)) return;
          await prunePhantomMembers(raw.id, raw.owner_id, rawMembers);
          await get().syncTrip(raw.id);
        })
      ).catch((err) => console.warn("[trips] phantom member cleanup failed:", err));
    } catch (err) {
      set((state) => ({
        isLoading: false,
        trips: state.trips.filter((t) => Boolean(t.ownerId)),
        activeTrip:
          state.activeTrip && state.trips.some((t) => t.id === state.activeTrip && t.ownerId)
            ? state.activeTrip
            : null,
      }));
      if (err instanceof ApiError && err.status === 401) return;
      console.error("[trips] fetchTrips error:", err);
    }
  },

  syncTrip: async (tripId) => {
    try {
      const apiTrip = await api.get<any>(`/trips/${tripId}`);
      const rawMembers = (apiTrip.members ?? []).map(mapApiMember);
      await prunePhantomMembers(tripId, apiTrip.owner_id, rawMembers);
      let updated = mapApiTrip(apiTrip);
      if (rawMembers.some(isPhantomTripMember)) {
        const refreshed = await api.get<any>(`/trips/${tripId}`);
        updated = mapApiTrip(refreshed);
      }
      set((state) => ({
        trips: state.trips.map((t) => {
          if (t.id !== tripId) return t;
          return {
            ...updated,
            aiMessages: t.aiMessages,
            // Always take server route to get latest memberSelections from all participants
            route: updated.route ?? t.route,
            groupMessages: t.groupMessages,
            activityVotes: t.activityVotes ?? {},
            itinerary: t.itinerary ?? {},
            creationState: updated.creationState ?? t.creationState,
            bookings: t.bookings?.length ? t.bookings : updated.bookings,
            tasks: t.tasks?.length ? t.tasks : updated.tasks,
            routePoints: t.routePoints?.length ? t.routePoints : updated.routePoints,
          };
        }),
      }));
    } catch (err) {
      if (err instanceof ApiError && err.status === 404) {
        console.warn("[trips] syncTrip skipped: trip not found on server", { tripId });
        return;
      }
      if (err instanceof ApiError && err.status === 401) return;
      console.error("[trips] syncTrip error:", err);
    }
  },

  setCreationState: (tripId, state) => {
    set((s) => ({
      trips: s.trips.map((t) =>
        t.id === tripId ? { ...t, creationState: state, updatedAt: new Date().toISOString() } : t
      ),
    }));
  },

  patchCreationState: async (tripId, partial) => {
    const trip = get().trips.find((t) => t.id === tripId);
    const current = trip?.creationState ?? DEFAULT_TRIP_CREATION_STATE;
    const merged = { ...current, ...partial };
    if (current.onboardingCompleted === true && partial.onboardingCompleted !== false) {
      merged.onboardingCompleted = true;
    }

    if (getIsGuest()) {
      set((s) => ({
        trips: s.trips.map((t) =>
          t.id === tripId
            ? { ...t, creationState: merged, updatedAt: new Date().toISOString() }
            : t
        ),
      }));
      return merged;
    }

    const saved = await api.patch<TripCreationState>(`/trips/${tripId}/creation`, partial);
    set((s) => ({
      trips: s.trips.map((t) =>
        t.id === tripId
          ? { ...t, creationState: saved, updatedAt: new Date().toISOString() }
          : t
      ),
    }));
    return saved;
  },

  createTrip: async (name, description = "") => {
    const isGuest = getIsGuest();

    // Гостевой режим — только локально, без API
    if (isGuest) {
      const tripId = `trip-${Date.now()}`;
      const newTrip: Trip = {
        id: tripId,
        name,
        description,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        aiMessages: [WELCOME_MESSAGE],
        route: null,
        groupMessages: [buildGuestTripSummaryMessage(tripId)],
        routePoints: [],
        totalBudget: 0,
        bookings: [],
        participantIds: [],
        members: [],
        pendingInvites: [],
        tasks: [],
        liveLocations: [],
        activityVotes: {},
        itinerary: {},
        creationState: { ...DEFAULT_TRIP_CREATION_STATE },
      };
      set((state) => ({
        trips: [...state.trips, newTrip],
        activeTrip: tripId,
      }));
      return tripId;
    }

    // Авторизованный — через API
    const apiTrip = await api.post<any>("/trips", { name, description });
    const trip = mapApiTrip(apiTrip);
    trip.aiMessages = [WELCOME_MESSAGE];
    set((state) => ({
      trips: [...state.trips, trip],
      activeTrip: trip.id,
    }));
    return trip.id;
  },

  deleteTrip: async (tripId) => {
    const { trips, activeTrip } = get();
    const targetTrip = trips.find((trip) => trip.id === tripId);
    const currentUserId = getAuthUserId();
    const keepTripId = activeTrip && activeTrip !== tripId ? activeTrip : null;
    const shellIds = shellTripIdsToPurge(trips, keepTripId).filter((id) => id !== tripId);
    const removeIds = [tripId, ...shellIds];

    if (!getIsGuest()) {
      if (targetTrip?.ownerId && currentUserId && targetTrip.ownerId !== currentUserId) {
        await api.delete(`/trips/${tripId}/members/${currentUserId}`);
      } else {
        try {
          await api.delete(`/trips/${tripId}`);
        } catch (error) {
          if (!(error instanceof ApiError) || error.status !== 403 || !currentUserId) throw error;
          await api.delete(`/trips/${tripId}/members/${currentUserId}`);
        }
      }
      await deleteTripsRemote(shellIds);
    }

    set((state) => ({
      trips: state.trips.filter((t) => !removeIds.includes(t.id)),
      activeTrip:
        state.activeTrip && removeIds.includes(state.activeTrip) ? null : state.activeTrip,
    }));
  },

  setActiveTrip: (tripId) => set({ activeTrip: tripId }),

  updateTrip: async (tripId, updates) => {
    const isGuest = getIsGuest();
    const { members: _members, participantIds: _participantIds, ...remoteUpdates } = updates;
    const safeUpdates = isGuest ? updates : remoteUpdates;
    const previousTrip = get().trips.find((trip) => trip.id === tripId);

    set((state) => ({
      trips: state.trips.map((t) =>
        t.id === tripId ? { ...t, ...safeUpdates, updatedAt: new Date().toISOString() } : t
      ),
    }));
    if (isGuest) return;

    try {
      const apiTrip = await api.patch<any>(`/trips/${tripId}`, {
        name: remoteUpdates.name,
        description: remoteUpdates.description,
        startDate: remoteUpdates.startDate,
        endDate: remoteUpdates.endDate,
        route: remoteUpdates.route,
        totalBudget: remoteUpdates.totalBudget,
        currency: remoteUpdates.currency,
        note: remoteUpdates.note,
        workspaceMode: remoteUpdates.workspaceMode,
      });
      const updated = mapApiTrip(apiTrip);
      set((state) => ({
        trips: state.trips.map((current) =>
          current.id !== tripId
            ? current
            : {
                ...current,
                ...updated,
                aiMessages: current.aiMessages,
                groupMessages: current.groupMessages,
                routePoints: current.routePoints,
                bookings: current.bookings,
                tasks: current.tasks,
                liveLocations: current.liveLocations,
                activityVotes: current.activityVotes,
                itinerary: current.itinerary,
              }
        ),
      }));
    } catch (err) {
      if (previousTrip) {
        set((state) => ({
          trips: state.trips.map((trip) => (trip.id === tripId ? previousTrip : trip)),
        }));
      }
      console.error("[trips] updateTrip error:", err);
      throw err;
    }
  },

  getTripById: (tripId) => {
    return get().trips.find((t) => t.id === tripId) ?? null;
  },

  clearAuthTrips: () => {
    if (getIsGuest()) return;
    set({ trips: [], activeTrip: null });
  },
});
