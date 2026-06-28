"use client";

import { useEffect } from "react";
import { useAuthStore } from "@/store/authStore";
import { useTripsStore } from "@/store/tripsStore";
import { useTripLocations } from "@/hooks/useTripWorkspaceSections";

/** Keep trip.routePoints aligned with backend location selections on any workspace page. */
export function useTripItinerarySync(tripId: string): void {
  const { isGuest } = useAuthStore();
  const setRoutePoints = useTripsStore((s) => s.setRoutePoints);
  const { data: tripLocations, hasLoaded } = useTripLocations(isGuest ? "" : tripId);

  useEffect(() => {
    if (isGuest || !hasLoaded || !tripLocations?.selected) return;
    const selected = tripLocations.selected as Array<{
      id: string;
      name: string;
      description: string;
      coordinates: [number, number];
      estimatedTime?: string;
    }>;
    setRoutePoints(
      tripId,
      selected.map((p) => ({
        id: p.id,
        name: p.name,
        coordinates: p.coordinates,
        description: p.description,
        estimatedTime: p.estimatedTime ?? "",
      }))
    );
  }, [hasLoaded, isGuest, setRoutePoints, tripId, tripLocations]);
}
