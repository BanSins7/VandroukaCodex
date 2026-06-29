import { saveLocationSelections } from "@/hooks/useTripWorkspaceSections";
import type { RouteStop as OnboardingRouteStop } from "@/onboarding/onboardingTypes";
import {
  buildRoutePointsFromCatalog,
  catalogToRoutePlaceInput,
  fetchCatalogLocationsByIds,
} from "@/lib/catalogLocations";
import {
  buildRoutePlanFromPlaces,
  syncLocationSelectionsToRoute,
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

export async function onboardingStopsToCatalogPlaces(
  stops: unknown[],
): Promise<Awaited<ReturnType<typeof fetchCatalogLocationsByIds>>> {
  const ids = parseOnboardingStops(stops).map((stop) => stop.placeId);
  return fetchCatalogLocationsByIds(ids);
}

export async function materializeOnboardingRoute(
  tripId: string,
  stops: unknown[],
  options?: { tripDays?: number; locale?: string },
): Promise<Trip["routePoints"] | null> {
  const catalogPlaces = await onboardingStopsToCatalogPlaces(stops);
  if (catalogPlaces.length === 0) return null;

  const routePlaces = catalogPlaces.map((place) =>
    catalogToRoutePlaceInput(place, options?.locale),
  );
  const tripDays = options?.tripDays ?? 3;
  const locationIds = routePlaces.map((place) => place.id);

  await saveLocationSelections(tripId, locationIds);
  await syncLocationSelectionsToRoute(tripId, routePlaces, tripDays);

  return buildRoutePointsFromCatalog(catalogPlaces, options?.locale);
}

export async function buildRoutePlanFromOnboardingStops(
  stops: unknown[],
  tripDays = 3,
  locale = "ru",
) {
  const catalogPlaces = await onboardingStopsToCatalogPlaces(stops);
  if (catalogPlaces.length === 0) return null;
  return buildRoutePlanFromPlaces(
    catalogPlaces.map((place) => catalogToRoutePlaceInput(place, locale)),
    tripDays,
  );
}
