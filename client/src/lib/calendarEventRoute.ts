import type { AppEvent } from "@/landing/data/eventsData";
import { addLocationSelection } from "@/hooks/useTripWorkspaceSections";
import { ensureTripOnServer } from "@/lib/ensureTripWorkspaceTrip";
import { dispatchItineraryUpdated } from "@/lib/tripItineraryEvents";
import { emitTripSync } from "@/lib/tripSyncBus";
import { useTripsStore } from "@/store/tripsStore";

export function eventHasRouteCoordinates(
  event: AppEvent | null | undefined,
): event is AppEvent {
  return Boolean(
    event
    && event.latitude != null
    && event.longitude != null
    && Number.isFinite(Number(event.latitude))
    && Number.isFinite(Number(event.longitude)),
  );
}

export async function addCalendarEventToTrip(
  event: AppEvent,
  tripId: string,
): Promise<void> {
  if (!eventHasRouteCoordinates(event)) {
    throw new Error("EVENT_COORDINATES_MISSING");
  }

  await ensureTripOnServer(tripId);
  await addLocationSelection(tripId, event.id, "manual");

  emitTripSync({
    type: "location:added",
    tripId,
    place: {
      id: event.id,
      name: event.title,
      description: event.description,
      coordinates: [Number(event.latitude), Number(event.longitude)],
      image: event.image || undefined,
    },
  });

  dispatchItineraryUpdated(tripId);
  await useTripsStore.getState().syncTrip(tripId).catch(() => undefined);
}
