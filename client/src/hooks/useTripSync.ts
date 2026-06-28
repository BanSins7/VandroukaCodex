"use client";

import { useEffect } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useTripsStore } from "@/store/tripsStore";
import { onTripSyncMany } from "@/lib/tripSyncBus";
import { dispatchItineraryUpdated } from "@/lib/tripItineraryEvents";
import { tripQueryKeys } from "@/lib/tripQueryKeys";

function invalidateTripSections(
  invalidate: (options: { queryKey: readonly unknown[]; exact?: boolean }) => Promise<void>,
  tripId: string,
  sections: Array<"route" | "budget" | "calendar" | "bookings" | "notes" | "locations">
) {
  return Promise.all(
    sections.map((section) => {
      switch (section) {
        case "route":
          return invalidate({ queryKey: tripQueryKeys.route(tripId) });
        case "budget":
          return invalidate({ queryKey: tripQueryKeys.budget(tripId) });
        case "calendar":
          return invalidate({ queryKey: ["api", `/trips/${tripId}/calendar`], exact: false });
        case "bookings":
          return invalidate({ queryKey: tripQueryKeys.bookings(tripId) });
        case "notes":
          return invalidate({ queryKey: tripQueryKeys.notes(tripId) });
        case "locations":
          return invalidate({ queryKey: tripQueryKeys.locations(tripId) });
      }
    })
  );
}

/**
 * Workspace-level orchestrator. Mounts once in TripWorkspaceLayoutClient.
 */
export function useTripSync(tripId: string): void {
  const queryClient = useQueryClient();

  useEffect(() => {
    if (!tripId) return;

    const invalidate = queryClient.invalidateQueries.bind(queryClient);

    const unsub = onTripSyncMany({
      "location:added": (event) => {
        if (event.tripId !== tripId) return;
        void invalidateTripSections(invalidate, tripId, ["locations", "route", "calendar"]);
        dispatchItineraryUpdated(tripId);
      },
      "location:removed": (event) => {
        if (event.tripId !== tripId) return;
        void invalidateTripSections(invalidate, tripId, ["locations", "route", "calendar"]);
        dispatchItineraryUpdated(tripId);
      },
      "route:stops-changed": (event) => {
        if (event.tripId !== tripId) return;
        void invalidateTripSections(invalidate, tripId, ["route", "calendar", "budget"]);
        dispatchItineraryUpdated(tripId);
      },
      "route:reordered": (event) => {
        if (event.tripId !== tripId) return;
        void invalidateTripSections(invalidate, tripId, ["route", "calendar"]);
        dispatchItineraryUpdated(tripId);
      },
      "booking:added": (event) => {
        if (event.tripId !== tripId) return;
        void invalidateTripSections(invalidate, tripId, ["bookings", "budget", "calendar"]);
        dispatchItineraryUpdated(tripId);
      },
      "booking:removed": (event) => {
        if (event.tripId !== tripId) return;
        void invalidateTripSections(invalidate, tripId, ["bookings", "budget", "calendar"]);
        dispatchItineraryUpdated(tripId);
      },
      "calendar:event-moved": (event) => {
        if (event.tripId !== tripId) return;
        void invalidateTripSections(invalidate, tripId, ["route", "calendar"]);
        window.dispatchEvent(
          new CustomEvent("trip-route-updated", { detail: { tripId } })
        );
      },
      "trip:dates-changed": (event) => {
        if (event.tripId !== tripId) return;
        void useTripsStore.getState().syncTrip(tripId).catch((err) => {
          console.warn("[tripSync] syncTrip after dates change failed:", err);
        });
        void invalidateTripSections(invalidate, tripId, [
          "route",
          "budget",
          "calendar",
          "bookings",
          "notes",
          "locations",
        ]);
        dispatchItineraryUpdated(tripId);
      },
    });

    return unsub;
  }, [tripId, queryClient]);
}
