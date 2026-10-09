import type { AppEvent } from "@/landing/data/eventsData";
import { api } from "@/lib/apiClient";
import { saveTripRoute } from "@/hooks/useTripWorkspaceSections";
import { ensureTripOnServer } from "@/lib/ensureTripWorkspaceTrip";
import { dispatchItineraryUpdated } from "@/lib/tripItineraryEvents";
import { useTripsStore } from "@/store/tripsStore";
import type { RouteLeg, RouteStop } from "@/types/tripRoute";

export function eventHasRouteCoordinates(event: AppEvent | null | undefined): event is AppEvent {
  if (!event || event.latitude == null || event.longitude == null) return false;
  const lat = Number(event.latitude);
  const lng = Number(event.longitude);
  // Calendar events are Belarus tourism POIs, not arbitrary world coordinates.
  return Number.isFinite(lat) && Number.isFinite(lng)
    && lat >= 51 && lat <= 57 && lng >= 22 && lng <= 34;
}

/** Create a custom geographic stop and let the route API rebuild the calendar.
 * An event is NOT a location_catalog row and must never use addLocationSelection. */
export async function addCalendarEventToTrip(event: AppEvent, tripId: string): Promise<void> {
  if (!eventHasRouteCoordinates(event)) throw new Error("EVENT_COORDINATES_MISSING");
  const trip = useTripsStore.getState().trips.find((item) => item.id === tripId);
  const tripStart = (trip?.startDate ?? trip?.creationState?.travelDates?.departureDate)?.slice(0, 10);
  const tripEnd = (trip?.endDate ?? trip?.creationState?.travelDates?.returnDate ?? tripStart)?.slice(0, 10);
  const eventStart = event.eventDate?.slice(0, 10);
  const eventEnd = event.eventEndDate?.slice(0, 10) ?? eventStart;
  if (!tripStart || !tripEnd || !eventStart || !eventEnd) throw new Error("EVENT_DATE_MISSING");
  const date = eventStart > tripStart ? eventStart : tripStart;
  if (date > eventEnd || date > tripEnd) throw new Error("EVENT_OUTSIDE_TRIP");

  const dayNumber = (key: string) => {
    const [year, month, day] = key.split("-").map(Number);
    return Date.UTC(year!, month! - 1, day!);
  };
  const day = Math.max(1, Math.round((dayNumber(date) - dayNumber(tripStart)) / 86400000) + 1);
  await ensureTripOnServer(tripId);
  const route = await api.get<{ stops: RouteStop[]; legs: RouteLeg[] }>(`/trips/${tripId}/route`);
  const stops = route.stops ?? [];
  if (stops.some((stop) => (stop.tags ?? []).some((tag) => tag?.id === `route-event:${event.id}`))) {
    throw new Error("EVENT_ALREADY_ADDED");
  }
  const position = stops.findIndex((stop) => stop.day > day);
  const index = position < 0 ? stops.length : position;
  const time = event.eventTime?.match(/\b([01]\d|2[0-3]):([0-5]\d)\b/);
  const stop: RouteStop = {
    id: `route-event-${event.id}`,
    type: "custom",
    day,
    time: time ? `${time[1]}:${time[2]}` : "12:00",
    name: event.title,
    description: event.description,
    image: event.image,
    coordinates: [Number(event.latitude), Number(event.longitude)],
    tags: [{ id: `route-event:${event.id}`, labelKey: "tripWorkspace.calendar.types.activity" }],
    source: "user-choice",
  };
  const nextStops = [...stops.slice(0, index), stop, ...stops.slice(index)];
  const byPair = new Map((route.legs ?? []).map((leg) => [`${leg.fromStopId}:${leg.toStopId}`, leg]));
  const nextLegs: RouteLeg[] = nextStops.slice(0, -1).map((current, i) => {
    const next = nextStops[i + 1]!;
    const old = byPair.get(`${current.id}:${next.id}`);
    return {
      id: old?.id ?? `event-leg-${i}`,
      fromStopId: current.id,
      toStopId: next.id,
      mode: old?.mode ?? "drive",
      duration: old?.duration ?? "—",
      distance: old?.distance ?? "—",
      via: old?.via,
    };
  });
  await saveTripRoute(tripId, { stops: nextStops, legs: nextLegs });
  dispatchItineraryUpdated(tripId);
  await useTripsStore.getState().syncTrip(tripId).catch(() => undefined);
}
