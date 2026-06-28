"use client";

import { useEffect } from "react";
import { useTripsStore } from "@/store/tripsStore";
import { onTripSyncMany } from "@/lib/tripSyncBus";
import { dispatchItineraryUpdated } from "@/lib/tripItineraryEvents";

/**
 * Workspace-level orchestrator. Mounts once in TripWorkspaceLayoutClient.
 *
 * Bridges the typed event bus to legacy `trip-route-updated` / `trip-calendar-updated`
 * window events so older views keep working, and triggers a backend `syncTrip` on
 * structural changes (date change, booking add, etc.) so server-derived data is fresh.
 *
 * Targeted view-level reactions (budget recompute, route re-stops) live inside the
 * views themselves — that keeps each view in charge of its own state.
 */
export function useTripSync(tripId: string): void {
  useEffect(() => {
    if (!tripId) return;

    const unsub = onTripSyncMany({
      "location:added": (event) => {
        if (event.tripId !== tripId) return;
        dispatchItineraryUpdated(tripId);
      },
      "location:removed": (event) => {
        if (event.tripId !== tripId) return;
        dispatchItineraryUpdated(tripId);
      },
      "route:stops-changed": (event) => {
        if (event.tripId !== tripId) return;
        dispatchItineraryUpdated(tripId);
      },
      "route:reordered": (event) => {
        if (event.tripId !== tripId) return;
        dispatchItineraryUpdated(tripId);
      },
      "booking:added": (event) => {
        if (event.tripId !== tripId) return;
        // Budget view also subscribes directly — here we just refresh server state
        // so route/calendar can pick up linked legs/events on next render.
        dispatchItineraryUpdated(tripId);
      },
      "booking:removed": (event) => {
        if (event.tripId !== tripId) return;
        dispatchItineraryUpdated(tripId);
      },
      "calendar:event-moved": (event) => {
        if (event.tripId !== tripId) return;
        // Calendar view persists its own changes; route may need to re-pick legs.
        window.dispatchEvent(
          new CustomEvent("trip-route-updated", { detail: { tripId } })
        );
      },
      "trip:dates-changed": (event) => {
        if (event.tripId !== tripId) return;
        // Full server refresh so calendar window can rebuild on the new range
        // and budget can recompute the per-day rate.
        void useTripsStore.getState().syncTrip(tripId).catch((err) => {
          console.warn("[tripSync] syncTrip after dates change failed:", err);
        });
        dispatchItineraryUpdated(tripId);
      },
    });

    return unsub;
  }, [tripId]);
}
