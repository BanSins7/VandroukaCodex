import { create } from "zustand";
import { persist } from "zustand/middleware";
import { sanitizeTripMembers } from "../lib/tripMembers";
import type { Trip } from "../types/trip";
import { createChatSlice } from "./trips/chatSlice";
import { createMembersSlice } from "./trips/membersSlice";
import { createPlanSlice } from "./trips/planSlice";
import { getIsGuest } from "./trips/session";
import type { TripsState } from "./trips/state";
import { createTripsSlice } from "./trips/tripsSlice";

export type * from "../types/trip";

export const useTripsStore = create<TripsState>()(
  persist(
    (set, get) => ({
      trips: [],
      activeTrip: null,
      isLoading: false,
      ...createTripsSlice(set, get),
      ...createChatSlice(set, get),
      ...createMembersSlice(set, get),
      ...createPlanSlice(set, get),
    }),
    {
      name: "vandrouka-trips",
      version: 3,
      migrate: (persistedState, version) => {
        if (!getIsGuest()) {
          return { trips: [], activeTrip: null };
        }
        const state = persistedState as { trips: Trip[] | null | undefined; activeTrip: string | null };
        const trips = Array.isArray(state.trips) ? state.trips : [];
        if (version < 3) {
          const sanitizedTrips = trips.map((t) => {
            const members = sanitizeTripMembers(t.members ?? []);
            return {
              ...t,
              members,
              participantIds: members.map((m) => m.id),
            };
          });
          return { ...state, trips: sanitizedTrips };
        }
        return { ...state, trips };
      },
      partialize: (state) =>
        getIsGuest()
          ? { trips: state.trips, activeTrip: state.activeTrip }
          : { trips: [], activeTrip: null },
      onRehydrateStorage: () => (state) => {
        if (!state || getIsGuest()) return;
        const trips = Array.isArray(state.trips) ? state.trips : [];
        const serverTrips = trips
          .filter((t) => Boolean(t.ownerId))
          .map((t) => {
            const members = sanitizeTripMembers(t.members ?? []);
            return { ...t, members, participantIds: members.map((m) => m.id) };
          });
        state.trips = serverTrips;
        if (state.activeTrip && !serverTrips.some((t) => t.id === state.activeTrip)) {
          state.activeTrip = serverTrips[0]?.id ?? null;
        }
      },
    }
  )
);
