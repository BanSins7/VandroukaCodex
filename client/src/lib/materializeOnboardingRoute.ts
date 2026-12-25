import { saveLocationSelections } from "@/hooks/useTripWorkspaceSections";
import type {
  RouteServiceStopSelection,
  RouteStop as OnboardingRouteStop,
} from "@/onboarding/onboardingTypes";
import {
  buildRoutePointsFromCatalog,
  catalogToRoutePlaceInput,
  fetchCatalogLocationsByIds,
} from "@/lib/catalogLocations";
import {
  buildRoutePlanFromPlaces,
  syncLocationSelectionsToRoute,
  type RouteEnhancementOptions,
  type RoutePlaceInput,
} from "@/lib/tripLocationRouteSync";
import type { Trip } from "@/store/tripsStore";
import type { RouteLeg, RouteStop } from "@/types/tripRoute";
import { api } from "@/lib/apiClient";
import { ensureTripOnServer } from "@/lib/ensureTripWorkspaceTrip";
import { dispatchItineraryUpdated } from "@/lib/tripItineraryEvents";
import type { ServiceStopPlaceInput } from "@/lib/routeServicePlaces";
import { fetchLegacyPlaces, localizedText, type LegacyPlace } from "@/lib/placeDirectory";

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
  const places = await fetchCatalogLocationsByIds(ids);
  const order = new Map(ids.map((id, index) => [id, index]));
  return places.sort((a, b) => (order.get(a.id) ?? 0) - (order.get(b.id) ?? 0));
}

function legacyToRoutePlaceInput(place: LegacyPlace, locale = "ru"): RoutePlaceInput {
  return {
    id: place.id,
    name: localizedText(place.names, locale),
    description: localizedText(place.descriptions, locale),
    coordinates: place.coordinates,
    image: place.image,
  };
}

function legacyToRoutePoint(place: LegacyPlace, locale = "ru"): Trip["routePoints"][number] {
  return {
    id: place.id,
    name: localizedText(place.names, locale),
    coordinates: place.coordinates,
    description: localizedText(place.descriptions, locale),
    estimatedTime: localizedText(place.visitTimes, locale),
  };
}

async function hasPersistedRoute(tripId: string, expectedStops: number): Promise<boolean> {
  const data = await api.get<{ stops?: RouteStop[] }>(`/trips/${tripId}/route`, {
    retry: true,
    timeoutMs: 25000,
  });
  return Array.isArray(data.stops) && data.stops.length >= expectedStops;
}

export async function materializeOnboardingRoute(
  tripId: string,
  stops: unknown[],
  options?: RouteEnhancementOptions & {
    locale?: string;
    selectedServiceStops?: RouteServiceStopSelection[];
  },
): Promise<{ routePoints: Trip["routePoints"]; plan: { stops: RouteStop[]; legs: RouteLeg[] } } | null> {
  const orderedStops = parseOnboardingStops(stops);
  const orderedIds = orderedStops.map((stop) => stop.placeId);
  if (orderedIds.length === 0) return null;

  const catalogPlaces = await onboardingStopsToCatalogPlaces(stops);
  const catalogById = new Map(catalogPlaces.map((place) => [place.id, place]));
  const legacyPlaces = await fetchLegacyPlaces(orderedIds.filter((id) => !catalogById.has(id)));
  const legacyById = new Map(legacyPlaces.map((place) => [place.id, place]));

  const routePlaces = orderedIds.flatMap((id) => {
    const catalogPlace = catalogById.get(id);
    if (catalogPlace) return [catalogToRoutePlaceInput(catalogPlace, options?.locale)];
    const legacyPlace = legacyById.get(id);
    return legacyPlace ? [legacyToRoutePlaceInput(legacyPlace, options?.locale)] : [];
  });
  if (routePlaces.length === 0) return null;

  const tripDays = options?.tripDays ?? 3;
  // Only explicitly selected service points may enter the route. Older trips
  // used to auto-resolve nearby lodging/food; that behavior is intentionally
  // removed so the platform never manufactures route points for the user.
  const allowedAnchors = new Set(orderedIds);
  const serviceInputs: ServiceStopPlaceInput[] = (options?.selectedServiceStops ?? [])
    .filter((selection) => {
      const [lat, lng] = selection.coordinates;
      return (
        allowedAnchors.has(selection.anchorId) &&
        Number.isFinite(lat) &&
        Number.isFinite(lng) &&
        lat !== 0 &&
        lng !== 0
      );
    })
    .map((selection) => ({
      ...selection,
      type: selection.kind === "lodging" ? "accommodation" : "restaurant",
    }));

  // Merge service inputs into routePlaces (attractions first, then services)
  const allPlaces: RoutePlaceInput[] = [...routePlaces, ...serviceInputs];
  const routeOptions = {
    ...options,
    includeServicePlaceholders: false,
  };

  const catalogLocationIds = routePlaces
    .filter((place) => catalogById.has(place.id))
    .map((place) => place.id);
  const plan = buildRoutePlanFromPlaces(allPlaces, tripDays, routeOptions);
  const routePoints = orderedIds.flatMap((id) => {
    const catalogPlace = catalogById.get(id);
    if (catalogPlace) return buildRoutePointsFromCatalog([catalogPlace], options?.locale);
    const legacyPlace = legacyById.get(id);
    return legacyPlace ? [legacyToRoutePoint(legacyPlace, options?.locale)] : [];
  });

  await ensureTripOnServer(tripId);
  if (catalogLocationIds.length > 0) {
    try {
      await saveLocationSelections(tripId, catalogLocationIds, "onboarding");
    } catch (error) {
      console.warn("[onboarding-route] location selections sync failed", error);
    }
  }
  await syncLocationSelectionsToRoute(tripId, allPlaces, tripDays, routeOptions);

  let persisted = await hasPersistedRoute(tripId, routePlaces.length).catch(() => false);
  if (!persisted) {
    await syncLocationSelectionsToRoute(tripId, allPlaces, tripDays, routeOptions);
    persisted = await hasPersistedRoute(tripId, routePlaces.length).catch(() => false);
  }
  if (!persisted) {
    throw new Error("Onboarding route was not persisted");
  }

  dispatchItineraryUpdated(tripId);

  return {
    routePoints,
    plan,
  };
}
