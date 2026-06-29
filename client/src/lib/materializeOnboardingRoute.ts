import { getAttractionById } from "@/constants/attractions";
import { saveLocationSelections } from "@/hooks/useTripWorkspaceSections";
import { getAttractionDisplayName } from "@/onboarding/routeGenerator";
import type { RouteStop as OnboardingRouteStop } from "@/onboarding/onboardingTypes";
import {
  buildRoutePlanFromPlaces,
  syncLocationSelectionsToRoute,
  type RoutePlaceInput,
} from "@/lib/tripLocationRouteSync";
import type { Trip } from "@/store/tripsStore";

function parseOnboardingStops(stops: unknown[]): OnboardingRouteStop[] {
  return stops
    .map((raw) => {
      if (!raw || typeof raw !== "object") return null;
      const record = raw as Record<string, unknown>;
      const placeId =
        typeof record.placeId === "string"
          ? record.placeId
          : typeof record.id === "string"
            ? record.id
            : null;
      const order = typeof record.order === "number" ? record.order : 0;
      if (!placeId) return null;
      return { placeId, order };
    })
    .filter((stop): stop is OnboardingRouteStop => stop != null)
    .sort((a, b) => a.order - b.order);
}

export function onboardingStopsToPlaces(
  stops: unknown[],
  locale = "ru",
): RoutePlaceInput[] {
  const seen = new Set<string>();
  const places: RoutePlaceInput[] = [];

  for (const stop of parseOnboardingStops(stops)) {
    if (seen.has(stop.placeId)) continue;
    const attraction = getAttractionById(stop.placeId);
    if (!attraction) continue;
    seen.add(stop.placeId);
    places.push({
      id: attraction.id,
      name: getAttractionDisplayName(attraction, locale),
      description: attraction.description,
      coordinates: attraction.coordinates,
      image: attraction.image,
    });
  }

  return places;
}

export function buildRoutePointsFromOnboardingStops(
  stops: unknown[],
  locale = "ru",
): Trip["routePoints"] {
  return onboardingStopsToPlaces(stops, locale).map((place) => {
    const attraction = getAttractionById(place.id)!;
    return {
      id: place.id,
      name: place.name,
      coordinates: place.coordinates,
      description: place.description,
      estimatedTime: attraction.estimatedTime,
    };
  });
}

export async function materializeOnboardingRoute(
  tripId: string,
  stops: unknown[],
  options?: { tripDays?: number; locale?: string },
): Promise<Trip["routePoints"] | null> {
  const places = onboardingStopsToPlaces(stops, options?.locale);
  if (places.length === 0) return null;

  const tripDays = options?.tripDays ?? 3;
  const locationIds = places.map((place) => place.id);

  await saveLocationSelections(tripId, locationIds);
  await syncLocationSelectionsToRoute(tripId, places, tripDays);

  return buildRoutePointsFromOnboardingStops(stops, options?.locale);
}

export function buildRoutePlanFromOnboardingStops(
  stops: unknown[],
  tripDays = 3,
  locale = "ru",
) {
  const places = onboardingStopsToPlaces(stops, locale);
  if (places.length === 0) return null;
  return buildRoutePlanFromPlaces(places, tripDays);
}
