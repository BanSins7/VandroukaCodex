import { create } from "zustand";
import { SAMPLE_ACTIVITIES } from "../constants";
import type { Activity } from "../types";
import { normalizeLatLngFromObject } from "../lib/coordinates";

interface ActivitiesState {
  activities: Activity[];
  loaded: boolean;
  fetch: () => Promise<void>;
  findById: (id: string) => Activity | undefined;
}

function mapDoc(a: Record<string, unknown>): Activity {
  return {
    id: String(a.id),
    name: String(a.name ?? ""),
    category: (() => {
      const cat = String(a.category ?? "");
      if (["castle", "palace", "church", "museum", "fortress", "religious", "memorial", "city", "estate"].includes(cat)) return "culture";
      if (cat === "nature") return "nature";
      if (cat === "food") return "food";
      if (cat === "entertainment") return "entertainment";
      return "other";
    })() as Activity["category"],
    price: Number(a.entryFee ?? 0),
    rating: Number(a.rating ?? 0),
    image: typeof a.image === "string" ? a.image : (a.image as any)?.url ?? "",
    description: String(a.description ?? ""),
    coordinates: normalizeLatLngFromObject(a),
    duration: String(a.estimatedTime ?? ""),
    city: String(a.city ?? ""),
    region: String(a.region ?? ""),
    imageSource: typeof a.imageSource === "string" ? a.imageSource : undefined,
    imageVerified: typeof a.imageVerified === "boolean" ? a.imageVerified : undefined,
    imageConfidence: typeof a.imageConfidence === "string" ? a.imageConfidence : undefined,
    imageNeedsReview: typeof a.imageNeedsReview === "boolean" ? a.imageNeedsReview : undefined,
    subcategory: typeof a.category === "string" && !["culture", "food", "nature", "entertainment", "other"].includes(String(a.category))
      ? String(a.category) : undefined,
  };
}

export const useActivitiesStore = create<ActivitiesState>((set, get) => ({
  activities: SAMPLE_ACTIVITIES,
  loaded: false,

  fetch: async () => {
    if (get().loaded) return;
    try {
      const res = await fetch("/api/attractions?limit=500&depth=0");
      const data = await res.json();
      const docs: Activity[] = (data.docs ?? []).map(mapDoc);
      if (docs.length > 0) {
        set({ activities: docs, loaded: true });
      } else {
        set({ loaded: true });
      }
    } catch {
      set({ loaded: true });
    }
  },

  findById: (id: string) => get().activities.find((a) => a.id === id),
}));
