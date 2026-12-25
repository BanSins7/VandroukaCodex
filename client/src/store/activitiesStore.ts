import { create } from "zustand";
import { fetchLegacyPlaces, type LegacyPlace } from "../lib/placeDirectory";

interface ActivitiesState {
  activities: LegacyPlace[];
  /** Loads the saved places that are not here yet. */
  load: (ids: string[]) => Promise<void>;
}

export const useActivitiesStore = create<ActivitiesState>((set, get) => ({
  activities: [],

  load: async (ids) => {
    const known = new Set(get().activities.map((activity) => activity.id));
    const missing = ids.filter((id) => !known.has(id));
    if (missing.length === 0) return;
    const places = await fetchLegacyPlaces(missing);
    set((state) => ({ activities: [...state.activities, ...places] }));
  },
}));
