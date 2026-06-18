import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { Activity } from '../types';
import { normalizeLatLng } from '../lib/coordinates';

interface RouteState {
  selectedActivities: string[];

  addActivity: (activity: Activity) => void;
  removeActivity: (activityId: string) => void;
  clearActivities: () => void;
}

function getCurrentUserId(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    const { useAuthStore } = require('./authStore');
    return useAuthStore.getState().user?.id ?? null;
  } catch {
    return null;
  }
}

// Computes distance between two lat/lon points (haversine)
function distanceBetween(a: [number, number], b: [number, number]): number {
  const toRad = (value: number) => (value * Math.PI) / 180;
  const lat1 = toRad(a[0]);
  const lat2 = toRad(b[0]);
  const dLat = toRad(b[0] - a[0]);
  const dLon = toRad(b[1] - a[1]);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) ** 2;
  return 6371000 * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

export function insertActivityIntoRoute(activity: Activity, currentRoute: any) {
  if (!currentRoute || !currentRoute.points || currentRoute.points.length === 0) {
    return {
      destination: activity.city || activity.name,
      description: `Маршрут с посещением ${activity.name}`,
      totalDuration: activity.duration || "1 день",
      points: [{
        name: activity.name,
        description: activity.description,
        coordinates: normalizeLatLng(activity.coordinates),
        category: activity.category,
        estimatedTime: activity.duration || "2 часа",
        estimatedCost: activity.price || 0,
      }],
      budget: {
        transport: 0,
        accommodation: 0,
        food: 50,
        activities: activity.price || 0,
        total: (activity.price || 0) + 50,
      },
    };
  }

  const newPoint = {
    name: activity.name,
    description: activity.description,
    coordinates: normalizeLatLng(activity.coordinates),
    category: activity.category,
    estimatedTime: activity.duration || "2 часа",
    estimatedCost: activity.price || 0,
  };

  const points = [...currentRoute.points];

  if (points.length === 1) {
    points.push(newPoint);
  } else {
    // Insert at position that minimizes total route distance (nearest-neighbor)
    let bestIndex = points.length;
    let minExtraDistance = Infinity;

    for (let i = 1; i <= points.length; i++) {
      let extraDistance: number;
      if (i === points.length) {
        extraDistance = distanceBetween(points[i - 1].coordinates, newPoint.coordinates);
      } else {
        const distBefore = distanceBetween(points[i - 1].coordinates, points[i].coordinates);
        const distNew =
          distanceBetween(points[i - 1].coordinates, newPoint.coordinates) +
          distanceBetween(newPoint.coordinates, points[i].coordinates);
        extraDistance = distNew - distBefore;
      }
      if (extraDistance < minExtraDistance) {
        minExtraDistance = extraDistance;
        bestIndex = i;
      }
    }

    points.splice(bestIndex, 0, newPoint);
  }

  const newActivityCost = activity.price || 0;
  const updatedBudget = {
    ...currentRoute.budget,
    activities: (currentRoute.budget?.activities || 0) + newActivityCost,
    total: (currentRoute.budget?.total || 0) + newActivityCost,
  };

  return { ...currentRoute, points, budget: updatedBudget };
}

function getTripsState() {
  if (typeof window === 'undefined') return null;
  try {
    const { useTripsStore } = require('./tripsStore');
    return useTripsStore.getState();
  } catch {
    return null;
  }
}

export const useRouteStore = create<RouteState>()(
  persist(
    (set) => ({
      selectedActivities: [],

      addActivity: (activity: Activity) => {
        set((state) => ({
          selectedActivities: [...state.selectedActivities, activity.id],
        }));

        if (typeof window !== 'undefined') {
          try {
            const tripsState = getTripsState();
            if (!tripsState) return;

            const activeTrip = tripsState.trips.find((t: any) => t.id === tripsState.activeTrip);
            if (!activeTrip) return;

            const updatedRoute = insertActivityIntoRoute(activity, activeTrip.route);

            const userId = getCurrentUserId();
            if (userId) {
              const existing = updatedRoute.memberSelections ?? {};
              const userPrev = existing[userId] ?? [];
              updatedRoute.memberSelections = {
                ...existing,
                [userId]: userPrev.includes(activity.id) ? userPrev : [...userPrev, activity.id],
              };
            }

            tripsState.setRoute(activeTrip.id, updatedRoute);
          } catch (err) {
            console.error('[routeStore] Failed to integrate activity into route:', err);
          }
        }
      },

      removeActivity: (activityId: string) => {
        set((state) => ({
          selectedActivities: state.selectedActivities.filter(id => id !== activityId),
        }));

        if (typeof window !== 'undefined') {
          try {
            const tripsState = getTripsState();
            if (!tripsState) return;

            const activeTrip = tripsState.trips.find((t: any) => t.id === tripsState.activeTrip);
            if (!activeTrip || !activeTrip.route) return;

            // Find the activity details so we can match by name in the route
            // Route points do not store activityId, so we match by name from activitiesStore
            let activityName: string | null = null;
            let activityCost = 0;
            try {
              const { useActivitiesStore } = require('./activitiesStore');
              const activity = useActivitiesStore.getState().findById(activityId);
              if (activity) {
                activityName = activity.name;
                activityCost = activity.price ?? 0;
              }
            } catch { /* activitiesStore unavailable */ }

            // Remove the first matching point by name (safe since names are unique per route)
            const points = [...activeTrip.route.points];
            let removedCost = activityCost;
            if (activityName) {
              const idx = points.findIndex((p: any) => p.name === activityName);
              if (idx !== -1) {
                removedCost = points[idx].estimatedCost ?? activityCost;
                points.splice(idx, 1);
              }
            }

            const updatedBudget = {
              ...activeTrip.route.budget,
              activities: Math.max(0, (activeTrip.route.budget?.activities || 0) - removedCost),
              total: Math.max(0, (activeTrip.route.budget?.total || 0) - removedCost),
            };

            const updatedRouteObj: any = {
              ...activeTrip.route,
              points,
              budget: updatedBudget,
            };

            const userId = getCurrentUserId();
            if (userId && updatedRouteObj.memberSelections?.[userId]) {
              updatedRouteObj.memberSelections = {
                ...updatedRouteObj.memberSelections,
                [userId]: updatedRouteObj.memberSelections[userId].filter(
                  (id: string) => id !== activityId
                ),
              };
            }

            tripsState.setRoute(activeTrip.id, updatedRouteObj);
          } catch (err) {
            console.error('[routeStore] Failed to remove activity from route:', err);
          }
        }
      },

      clearActivities: () => {
        set({ selectedActivities: [] });
      },
    }),
    { name: 'vandrouka-route' }
  )
);
