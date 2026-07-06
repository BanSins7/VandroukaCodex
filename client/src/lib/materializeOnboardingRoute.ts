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
  type RouteEnhancementOptions,
  type RoutePlaceInput,
} from "@/lib/tripLocationRouteSync";
import type { Trip } from "@/store/tripsStore";
import type { RouteLeg, RouteStop } from "@/types/tripRoute";
import { api } from "@/lib/apiClient";
import { getAttractionById } from "@/constants/attractions";
import { ensureTripOnServer } from "@/lib/ensureTripWorkspaceTrip";
import { dispatchItineraryUpdated } from "@/lib/tripItineraryEvents";
import { resolveServiceStopsForRoute } from "@/lib/routeServicePlaces";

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

function attractionToRoutePlaceInput(id: string, locale = "ru"): RoutePlaceInput | null {
  const attraction = getAttractionById(id);
  if (!attraction) return null;
  const english = locale.startsWith("en") || locale.startsWith("zh");
  return {
    id: attraction.id,
    name: english ? attraction.nameEn || attraction.name : attraction.name,
    description: english
      ? attraction.descriptionEn || attraction.description
      : attraction.description,
    coordinates: attraction.coordinates,
    image: attraction.image,
  };
}

function attractionToRoutePoint(id: string, locale = "ru"): Trip["routePoints"][number] | null {
  const attraction = getAttractionById(id);
  if (!attraction) return null;
  const english = locale.startsWith("en") || locale.startsWith("zh");
  return {
    id: attraction.id,
    name: english ? attraction.nameEn || attraction.name : attraction.name,
    coordinates: attraction.coordinates,
    description: english
      ? attraction.descriptionEn || attraction.description
      : attraction.description,
    estimatedTime: attraction.estimatedTime,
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
  options?: RouteEnhancementOptions & { locale?: string },
): Promise<{ routePoints: Trip["routePoints"]; plan: { stops: RouteStop[]; legs: RouteLeg[] } } | null> {
  const orderedStops = parseOnboardingStops(stops);
  const orderedIds = orderedStops.map((stop) => stop.placeId);
  if (orderedIds.length === 0) return null;

  const catalogPlaces = await onboardingStopsToCatalogPlaces(stops);
  const catalogById = new Map(catalogPlaces.map((place) => [place.id, place]));

  const routePlaces = orderedIds.flatMap((id) => {
    const catalogPlace = catalogById.get(id);
    if (catalogPlace) return [catalogToRoutePlaceInput(catalogPlace, options?.locale)];
    const attractionPlace = attractionToRoutePlaceInput(id, options?.locale);
    return attractionPlace ? [attractionPlace] : [];
  });
  if (routePlaces.length === 0) return null;

  const tripDays = options?.tripDays ?? 3;
  const locale = options?.locale ?? "ru";

  // ── Resolve lodging/food from OSM/catalog and merge into route places ────
  const servicePlaces = await resolveServiceStopsForRoute(
    orderedIds.map((id, index) => {
      const place = catalogById.get(id);
      const stop = orderedStops[index];
      return {
        id: stop?.placeId ?? id,
        name: place ? (locale.startsWith("en") || locale.startsWith("zh") ? place.nameEn || place.name : place.name) : stop?.title ?? id,
        coordinates: place?.coordinates ?? stop?.coordinates ?? [0, 0],
      };
    }),
    locale,
  );

  // Merge service inputs into routePlaces (attractions first, then services)
  const allPlaces: RoutePlaceInput[] = [...routePlaces, ...servicePlaces.inputs];

  const catalogLocationIds = routePlaces
    .filter((place) => catalogById.has(place.id))
    .map((place) => place.id);
  const plan = buildRoutePlanFromPlaces(allPlaces, tripDays, options);
  const routePoints = orderedIds.flatMap((id) => {
    const catalogPlace = catalogById.get(id);
    if (catalogPlace) return buildRoutePointsFromCatalog([catalogPlace], options?.locale);
    const attractionPoint = attractionToRoutePoint(id, options?.locale);
    return attractionPoint ? [attractionPoint] : [];
  });

  await ensureTripOnServer(tripId);
  if (catalogLocationIds.length > 0) {
    try {
      await saveLocationSelections(tripId, catalogLocationIds);
    } catch (error) {
      console.warn("[onboarding-route] location selections sync failed", error);
    }
  }
  await syncLocationSelectionsToRoute(tripId, allPlaces, tripDays, options);

  let persisted = await hasPersistedRoute(tripId, routePlaces.length).catch(() => false);
  if (!persisted) {
    await syncLocationSelectionsToRoute(tripId, allPlaces, tripDays, options);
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

export async function buildRoutePlanFromOnboardingStops(
  stops: unknown[],
  tripDays = 3,
  locale = "ru",
  options: RouteEnhancementOptions = {},
) {
  const orderedStops = parseOnboardingStops(stops);
  const orderedIds = orderedStops.map((stop) => stop.placeId);
  if (orderedIds.length === 0) return null;

  const catalogPlaces = await onboardingStopsToCatalogPlaces(stops);
  const catalogById = new Map(catalogPlaces.map((place) => [place.id, place]));
  const routePlaces = orderedIds.flatMap((id) => {
    const catalogPlace = catalogById.get(id);
    if (catalogPlace) return [catalogToRoutePlaceInput(catalogPlace, locale)];
    const attractionPlace = attractionToRoutePlaceInput(id, locale);
    return attractionPlace ? [attractionPlace] : [];
  });
  if (routePlaces.length === 0) return null;

  // Resolve and merge lodging/food from OSM/catalog
  const servicePlaces = await resolveServiceStopsForRoute(
    orderedIds.map((id, index) => {
      const place = catalogById.get(id);
      const stop = orderedStops[index];
      return {
        id: stop?.placeId ?? id,
        name: place ? (locale.startsWith("en") || locale.startsWith("zh") ? place.nameEn || place.name : place.name) : stop?.title ?? id,
        coordinates: place?.coordinates ?? stop?.coordinates ?? [0, 0],
      };
    }),
    locale,
  );

  const allPlaces = [...routePlaces, ...servicePlaces.inputs];
  return buildRoutePlanFromPlaces(allPlaces, tripDays, options);
}
