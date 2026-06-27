import type { CatalogLocation } from "@/types/tripLocationsCatalog";
import type { RouteLeg, RouteStop } from "@/types/tripRoute";
import { saveTripRoute } from "@/hooks/useTripWorkspaceSections";

export type RoutePlaceInput = {
  id: string;
  name: string;
  description: string;
  coordinates: [number, number];
  image?: string;
};

export function resolveCatalogPlaces(
  ids: Iterable<string>,
  catalog: CatalogLocation[]
): RoutePlaceInput[] {
  const byId = new Map(catalog.map((p) => [p.id, p]));
  const places: RoutePlaceInput[] = [];
  for (const id of ids) {
    const place = byId.get(id);
    if (!place) continue;
    places.push({
      id: place.id,
      name: place.name,
      description: place.description,
      coordinates: place.coordinates,
      image: place.image,
    });
  }
  return places;
}

export function buildRoutePlanFromPlaces(places: RoutePlaceInput[]): {
  stops: RouteStop[];
  legs: RouteLeg[];
} {
  const stops: RouteStop[] = places.map((place, index) => ({
    id: place.id,
    day: Math.floor(index / 2) + 1,
    time: `${String(10 + (index % 2) * 4).padStart(2, "0")}:00`,
    name: place.name,
    description: place.description,
    coordinates: place.coordinates,
    image: place.image,
    tags: [],
    showStart: index === 0,
  }));

  const legs: RouteLeg[] = [];
  for (let i = 0; i < stops.length - 1; i += 1) {
    const from = stops[i]!;
    const to = stops[i + 1]!;
    legs.push({
      id: `leg-${from.id}-${to.id}`,
      fromStopId: from.id,
      toStopId: to.id,
      mode: "drive",
      duration: "45 мин",
      distance: "50 км",
    });
  }

  return { stops, legs };
}

export async function syncLocationSelectionsToRoute(tripId: string, places: RoutePlaceInput[]) {
  const plan = buildRoutePlanFromPlaces(places);
  return saveTripRoute(tripId, plan);
}
