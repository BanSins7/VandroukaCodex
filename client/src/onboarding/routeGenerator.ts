import {
  TOP_BELARUS_ATTRACTIONS,
  getAttractionById,
  type Attraction,
} from "@/constants/attractions";
import type { TripGoal, DepartureLocation, TravelDates } from "./onboardingTypes";
import { localizeAttraction } from "@/i18n/publicContent";

const MINSK_LAT = 53.9006;
const MINSK_LNG = 27.559;

const GOAL_CATEGORY_MAP: Record<TripGoal, Attraction["category"][]> = {
  castles: ["castle", "palace", "fortress"],
  culture: ["museum", "church", "estate", "industrial"],
  nature: ["nature"],
  gastro: ["museum", "church", "estate"],
  active: ["nature"],
  family: ["nature", "museum", "castle"],
};

function getDepartureCoords(dep: DepartureLocation): [number, number] {
  return [dep.lat ?? MINSK_LAT, dep.lng ?? MINSK_LNG];
}

function haversineKm(a: [number, number], b: [number, number]): number {
  const R = 6371;
  const dLat = ((b[0] - a[0]) * Math.PI) / 180;
  const dLon = ((b[1] - a[1]) * Math.PI) / 180;
  const sinLat = Math.sin(dLat / 2);
  const sinLon = Math.sin(dLon / 2);
  const h =
    sinLat * sinLat +
    Math.cos((a[0] * Math.PI) / 180) *
      Math.cos((b[0] * Math.PI) / 180) *
      sinLon *
      sinLon;
  return R * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

function tripDays(dates: TravelDates): number {
  if (!dates.departureDate || !dates.returnDate) return 3;
  const d1 = new Date(dates.departureDate).getTime();
  const d2 = new Date(dates.returnDate).getTime();
  const days = Math.max(1, Math.round((d2 - d1) / 86400000) + 1);
  return Math.min(days, 14);
}

export function generateRoute(
  goal: TripGoal,
  departure: DepartureLocation,
  dates: TravelDates,
): { routePlaceIds: string[]; recommendedIds: string[] } {
  const depCoords = getDepartureCoords(departure);
  const days = tripDays(dates);
  const targetCategories = GOAL_CATEGORY_MAP[goal] ?? [];

  const goalPlaces = TOP_BELARUS_ATTRACTIONS.filter((a) =>
    targetCategories.includes(a.category),
  );

  const scored = goalPlaces.map((a) => {
    const distFromDep = haversineKm(depCoords, a.coordinates);
    const distScore = Math.max(0, 1 - distFromDep / 500);
    const ratingScore = a.rating / 5;
    const feeScore = a.entryFee === 0 ? 0.2 : a.entryFee != null ? 0.1 : 0;
    const score = distScore * 0.5 + ratingScore * 0.3 + feeScore * 0.2;
    return { attraction: a, score, distFromDep };
  });

  scored.sort((a, b) => b.score - a.score);

  const maxRouteStops = Math.min(Math.max(days + 1, 3), 5);
  const routeStops: Attraction[] = [];
  const usedIds = new Set<string>();

  for (const { attraction } of scored) {
    if (routeStops.length >= maxRouteStops) break;
    if (usedIds.has(attraction.id)) continue;

    if (routeStops.length === 0) {
      routeStops.push(attraction);
      usedIds.add(attraction.id);
    } else {
      const last = routeStops[routeStops.length - 1];
      const dist = haversineKm(last.coordinates, attraction.coordinates);
      if (dist > 0 && dist < 500) {
        routeStops.push(attraction);
        usedIds.add(attraction.id);
      }
    }
  }

  // If we still don't have enough, relax the distance filter
  if (routeStops.length < 3) {
    for (const { attraction } of scored) {
      if (routeStops.length >= 3) break;
      if (usedIds.has(attraction.id)) continue;
      routeStops.push(attraction);
      usedIds.add(attraction.id);
    }
  }

  if (routeStops.length === 0 && scored.length > 0) {
    routeStops.push(scored[0].attraction);
    usedIds.add(scored[0].attraction.id);
  }

  const recommended = scored
    .filter((s) => !usedIds.has(s.attraction.id))
    .slice(0, 6)
    .map((s) => s.attraction.id);

  return {
    routePlaceIds: routeStops.map((a) => a.id),
    recommendedIds: recommended,
  };
}

export function getAttractionDisplayName(
  a: Attraction,
  lang: string,
): string {
  return localizeAttraction(a, lang).name;
}

export function getAttractionDisplayDescription(
  a: Attraction,
  lang: string,
): string {
  return localizeAttraction(a, lang).description;
}

export function computeDistanceFromDeparture(
  a: Attraction,
  departure: DepartureLocation,
): number {
  const depCoords = getDepartureCoords(departure);
  return Math.round(haversineKm(depCoords, a.coordinates));
}

export function isValidPlaceId(id: string): boolean {
  return getAttractionById(id) !== undefined;
}

export function mapGoalToCategoryLabel(goal: TripGoal): string {
  const map: Record<TripGoal, string> = {
    castles: "CASTLE",
    culture: "HISTORY",
    nature: "NATURE",
    gastro: "FOOD",
    active: "ACTIVE",
    family: "FAMILY",
  };
  return map[goal] ?? "OTHER";
}

export function mapAttractionCategoryToLabel(
  category: Attraction["category"],
): string {
  const map: Record<Attraction["category"], string> = {
    castle: "CASTLE",
    palace: "PALACE",
    church: "CHURCH",
    nature: "NATURE",
    museum: "MUSEUM",
    fortress: "FORTRESS",
    industrial: "INDUSTRIAL",
    estate: "ESTATE",
  };
  return map[category] ?? "OTHER";
}
