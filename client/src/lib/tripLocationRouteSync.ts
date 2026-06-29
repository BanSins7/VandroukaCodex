import type { CatalogLocation } from "@/types/tripLocationsCatalog";
import type { RouteLeg, RouteStop } from "@/types/tripRoute";
import { saveTripRoute } from "@/hooks/useTripWorkspaceSections";
import { catalogDisplayName } from "@/lib/catalogLocations";
import { resolveCatalogImageSrc } from "@/lib/catalogPhoto";
import { stopDayAndTime } from "@/lib/tripTravelDates";

export type RoutePlaceInput = {
  id: string;
  name: string;
  description: string;
  coordinates: [number, number];
  image?: string;
};

export function resolveCatalogPlaces(
  ids: Iterable<string>,
  catalog: CatalogLocation[],
  locale = "ru",
): RoutePlaceInput[] {
  const byId = new Map(catalog.map((p) => [p.id, p]));
  const places: RoutePlaceInput[] = [];
  for (const id of ids) {
    const place = byId.get(id);
    if (!place) continue;
    places.push({
      id: place.id,
      name: catalogDisplayName(place, locale),
      description: place.description,
      coordinates: place.coordinates,
      image: resolveCatalogImageSrc(place),
    });
  }
  return places;
}

export function buildRoutePlanFromPlaces(
  places: RoutePlaceInput[],
  tripDays = 3
): {
  stops: RouteStop[];
  legs: RouteLeg[];
} {
  const stops: RouteStop[] = places.map((place, index) => {
    const { day, time } = stopDayAndTime(index, places.length, tripDays);
    return {
      id: place.id,
      day,
      time,
      name: place.name,
      description: place.description,
      coordinates: place.coordinates,
      image: place.image,
      tags: [],
      showStart: index === 0,
    };
  });

  const legs: RouteLeg[] = [];
  for (let i = 0; i < stops.length - 1; i += 1) {
    const from = stops[i]!;
    const to = stops[i + 1]!;
    legs.push({
      id: `leg-${from.id}-${to.id}`,
      fromStopId: from.id,
      toStopId: to.id,
      mode: "drive",
      duration: "…",
      distance: "…",
    });
  }

  return { stops, legs };
}

export async function syncLocationSelectionsToRoute(
  tripId: string,
  places: RoutePlaceInput[],
  tripDays = 3
) {
  const plan = buildRoutePlanFromPlaces(places, tripDays);
  return saveTripRoute(tripId, plan);
}
