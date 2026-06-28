import { create } from "zustand";
import { SAMPLE_ACTIVITIES } from "../constants";
import type { Activity } from "../types";

interface ActivitiesState {
  activities: Activity[];
  loaded: boolean;
  fetch: () => Promise<void>;
  findById: (id: string) => Activity | undefined;
}

export const useActivitiesStore = create<ActivitiesState>((set, get) => ({
  activities: SAMPLE_ACTIVITIES,
  loaded: false,

  fetch: async () => {
    if (get().loaded) return;
    set({ activities: SAMPLE_ACTIVITIES, loaded: true });
  },

  findById: (id: string) => get().activities.find((a) => a.id === id),
}));
