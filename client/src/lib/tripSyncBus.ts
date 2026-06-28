/**
 * Centralized typed event bus for cross-subsystem trip workspace synchronization.
 *
 * Replaces the anemic window-event approach where every change just shouted
 * "tripId, refetch yourselves". Here events carry the diff (what added/removed)
 * so subscribers can apply targeted cascade updates instead of full refetches.
 *
 * Pattern: subscribe in TripWorkspaceLayoutClient via useTripSync; individual
 * views also subscribe to events they personally need (Budget reacts to
 * booking:added; Calendar reacts to trip:dates-changed; etc).
 */

import type { TripBooking } from "@/store/tripsStore";

export interface RoutePointPayload {
  id: string;
  name: string;
  description: string;
  coordinates: [number, number];
  estimatedTime?: string;
  image?: string;
}

export type TripSyncEvent =
  | { type: "location:added"; tripId: string; place: RoutePointPayload }
  | { type: "location:removed"; tripId: string; placeId: string; placeName?: string }
  | { type: "route:stops-changed"; tripId: string; stops: RoutePointPayload[] }
  | { type: "route:reordered"; tripId: string; stopIds: string[] }
  | {
      type: "route:stop-time-changed";
      tripId: string;
      stopId: string;
      day: number;
      time: string;
    }
  | { type: "booking:added"; tripId: string; booking: TripBooking }
  | { type: "booking:removed"; tripId: string; bookingId: string; booking?: TripBooking }
  | {
      type: "calendar:event-moved";
      tripId: string;
      eventId: string;
      date: string;
      position: number;
    }
  | {
      type: "trip:dates-changed";
      tripId: string;
      startDate?: string;
      endDate?: string;
    };

export type TripSyncEventType = TripSyncEvent["type"];

type Listener<E extends TripSyncEvent = TripSyncEvent> = (event: E) => void;

const listeners = new Map<TripSyncEventType, Set<Listener>>();

function bucket(type: TripSyncEventType): Set<Listener> {
  let set = listeners.get(type);
  if (!set) {
    set = new Set();
    listeners.set(type, set);
  }
  return set;
}

/** Emit a typed event to all subscribers. Safe to call from any scope. */
export function emitTripSync(event: TripSyncEvent): void {
  const set = listeners.get(event.type);
  if (!set || set.size === 0) return;
  // Iterate over snapshot so subscribers can safely unsubscribe inside handler.
  for (const fn of [...set]) {
    try {
      fn(event);
    } catch (err) {
      console.error(`[tripSync] listener for ${event.type} threw:`, err);
    }
  }
}

/**
 * Subscribe to a single typed event. Returns an unsubscribe function.
 *
 * Usage:
 *   useEffect(() => onTripSync("booking:added", (event) => { ... }), []);
 */
export function onTripSync<T extends TripSyncEventType>(
  type: T,
  handler: (event: Extract<TripSyncEvent, { type: T }>) => void
): () => void {
  const set = bucket(type);
  const listener = handler as Listener;
  set.add(listener);
  return () => {
    set.delete(listener);
  };
}

/** Subscribe to many event types at once. Returns combined unsubscribe. */
export function onTripSyncMany(
  handlers: {
    [T in TripSyncEventType]?: (event: Extract<TripSyncEvent, { type: T }>) => void;
  }
): () => void {
  const cleanups: Array<() => void> = [];
  for (const [type, handler] of Object.entries(handlers)) {
    if (!handler) continue;
    cleanups.push(
      onTripSync(
        type as TripSyncEventType,
        handler as (event: TripSyncEvent) => void
      )
    );
  }
  return () => {
    for (const fn of cleanups) fn();
  };
}

/** Wipe all subscribers — only used in tests / hot-reload safety. */
export function clearTripSync(): void {
  listeners.clear();
}
