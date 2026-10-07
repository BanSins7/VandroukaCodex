import type { TripGoal } from "@/onboarding/onboardingTypes";
import type { CatalogLocation } from "@/types/tripLocationsCatalog";
import {
  catalogDescription,
  catalogDisplayName,
  fetchCatalogLocationsForRouteSuggestions,
} from "@/lib/catalogLocations";
import { resolveCatalogImageSrc } from "@/lib/catalogPhoto";

const EARTH_RADIUS_KM = 6371.0088;
const DEFAULT_ROUTE_RADIUS_KM = 10;
const DEFAULT_SUGGESTION_LIMIT = 24;
const ROUTE_GEOMETRY_THINNING_KM = 0.65;
const MIN_SUGGESTION_SPACING_KM = 1.25;

const GOAL_CATEGORY: Partial<Record<TripGoal, string>> = {
  gastro: "food",
  nature: "nature",
  active: "entertainment",
  family: "entertainment",
  culture: "culture",
  castles: "culture",
};

const GOAL_KEYWORDS: Record<TripGoal, string[]> = {
  gastro: ["gastro", "food", "restaurant", "cafe", "кухн", "ресторан", "кафе", "еда", "дегустац", "гастра", "рэстаран"],
  castles: ["castle", "palace", "manor", "fort", "замок", "дворец", "усадьб", "крепост", "палац", "сядзіб", "форт"],
  nature: ["nature", "park", "reserve", "lake", "forest", "marsh", "природ", "парк", "озер", "лес", "болот", "заповед", "прырод", "возер", "лес", "балот"],
  active: ["active", "sport", "trail", "hike", "bike", "kayak", "ski", "вел", "поход", "байдар", "лыж", "спорт", "маршрут", "актив"],
  culture: ["culture", "museum", "history", "heritage", "культур", "музей", "истор", "наслед", "культура", "гістор", "спадч"],
  family: ["family", "children", "kids", "zoo", "park", "семейн", "дет", "зоопарк", "ребен", "сямейн", "дзец"],
};

export interface RouteNearbySuggestion {
  id: string;
  name: string;
  description: string;
  image?: string;
  coordinates: [number, number];
  category: string;
  distanceKm: number;
  score: number;
  matchedGoals: TripGoal[];
}

export interface BuildRouteNearbySuggestionsOptions {
  routeGeometry: [number, number][];
  goals: TripGoal[];
  customWish: string;
  locale: string;
  excludedIds?: Iterable<string>;
  dismissedIds?: Iterable<string>;
  radiusKm?: number;
  limit?: number;
}

function toRadians(value: number): number {
  return (value * Math.PI) / 180;
}

export function haversineDistanceKm(
  a: [number, number],
  b: [number, number],
): number {
  const lat1 = toRadians(a[0]);
  const lat2 = toRadians(b[0]);
  const dLat = lat2 - lat1;
  const dLng = toRadians(b[1] - a[1]);
  const sinLat = Math.sin(dLat / 2);
  const sinLng = Math.sin(dLng / 2);
  const h = sinLat * sinLat + Math.cos(lat1) * Math.cos(lat2) * sinLng * sinLng;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.min(1, Math.sqrt(h)));
}

function pointToSegmentDistanceKm(
  point: [number, number],
  start: [number, number],
  end: [number, number],
): number {
  const referenceLat = toRadians(point[0]);
  const project = ([lat, lng]: [number, number]) => ({
    x: EARTH_RADIUS_KM * toRadians(lng - point[1]) * Math.cos(referenceLat),
    y: EARTH_RADIUS_KM * toRadians(lat - point[0]),
  });

  const a = project(start);
  const b = project(end);
  const abX = b.x - a.x;
  const abY = b.y - a.y;
  const denominator = abX * abX + abY * abY;
  if (denominator <= Number.EPSILON) return Math.hypot(a.x, a.y);

  const t = Math.max(0, Math.min(1, (-(a.x * abX + a.y * abY)) / denominator));
  const nearestX = a.x + t * abX;
  const nearestY = a.y + t * abY;
  return Math.hypot(nearestX, nearestY);
}

export function thinRouteGeometry(
  geometry: [number, number][],
  minSpacingKm = ROUTE_GEOMETRY_THINNING_KM,
): [number, number][] {
  const valid = geometry.filter(
    ([lat, lng]) => Number.isFinite(lat) && Number.isFinite(lng) && lat !== 0 && lng !== 0,
  );
  if (valid.length <= 2) return valid;

  const thinned: [number, number][] = [valid[0]!];
  for (let index = 1; index < valid.length - 1; index += 1) {
    const point = valid[index]!;
    const previous = thinned[thinned.length - 1]!;
    if (haversineDistanceKm(previous, point) >= minSpacingKm) thinned.push(point);
  }
  const last = valid[valid.length - 1]!;
  if (haversineDistanceKm(thinned[thinned.length - 1]!, last) > 0.01) thinned.push(last);
  return thinned;
}

export function distanceToRouteKm(
  point: [number, number],
  routeGeometry: [number, number][],
): number {
  if (routeGeometry.length === 0) return Number.POSITIVE_INFINITY;
  if (routeGeometry.length === 1) return haversineDistanceKm(point, routeGeometry[0]!);

  let best = Number.POSITIVE_INFINITY;
  for (let index = 0; index < routeGeometry.length - 1; index += 1) {
    const distance = pointToSegmentDistanceKm(point, routeGeometry[index]!, routeGeometry[index + 1]!);
    if (distance < best) best = distance;
    if (best < 0.05) break;
  }
  return best;
}

function normalizedSearchText(place: CatalogLocation): string {
  return [
    place.name,
    place.displayName,
    place.nameRu,
    place.nameEn,
    place.nameBe,
    place.nameZh,
    place.description,
    place.sourceCategory,
    place.category,
    place.city,
    place.region,
    ...(place.themeTags ?? []),
    ...(place.aliases ?? []),
    ...(place.protectedAreaTags ?? []),
  ]
    .filter(Boolean)
    .join(" ")
    .toLocaleLowerCase();
}

function wishTokens(value: string): string[] {
  return [...new Set(
    value
      .toLocaleLowerCase()
      .split(/[^\p{L}\p{N}-]+/u)
      .map((token) => token.trim())
      .filter((token) => token.length >= 3)
      .slice(0, 18),
  )];
}

function interestScore(
  place: CatalogLocation,
  goals: TripGoal[],
  customWish: string,
): { score: number; matchedGoals: TripGoal[] } {
  const text = normalizedSearchText(place);
  const matchedGoals: TripGoal[] = [];
  let score = 0;

  for (const goal of goals) {
    let matched = false;
    const category = GOAL_CATEGORY[goal];
    if (category && place.category === category) {
      score += 4;
      matched = true;
    }
    const keywordMatches = GOAL_KEYWORDS[goal].filter((keyword) => text.includes(keyword)).length;
    if (keywordMatches > 0) {
      score += Math.min(4, keywordMatches * 1.4);
      matched = true;
    }
    if (matched) matchedGoals.push(goal);
  }

  const tokens = wishTokens(customWish);
  const matchedTokens = tokens.filter((token) => text.includes(token)).length;
  if (matchedTokens > 0) score += Math.min(6, matchedTokens * 1.5);

  if (place.unescoStatus === "world-heritage") score += 1.2;
  else if (place.unescoStatus === "tentative") score += 0.6;
  if (place.alesyaEnabled) score += 0.35;
  if (typeof place.rating === "number" && Number.isFinite(place.rating)) {
    score += Math.max(0, Math.min(1, place.rating / 5));
  }

  // Trips created before multi-goal onboarding may have no stored preferences.
  // Keep nearby quality signals useful instead of returning an empty map.
  if (goals.length === 0 && tokens.length === 0) score += 2;

  return { score, matchedGoals };
}

function pickDistributedSuggestions(
  suggestions: RouteNearbySuggestion[],
  limit: number,
): RouteNearbySuggestion[] {
  const accepted: RouteNearbySuggestion[] = [];
  for (const suggestion of suggestions) {
    const tooClose = accepted.some(
      (current) => haversineDistanceKm(current.coordinates, suggestion.coordinates) < MIN_SUGGESTION_SPACING_KM,
    );
    if (tooClose) continue;
    accepted.push(suggestion);
    if (accepted.length >= limit) break;
  }
  return accepted;
}

export async function buildRouteNearbySuggestions({
  routeGeometry,
  goals,
  customWish,
  locale,
  excludedIds = [],
  dismissedIds = [],
  radiusKm = DEFAULT_ROUTE_RADIUS_KM,
  limit = DEFAULT_SUGGESTION_LIMIT,
}: BuildRouteNearbySuggestionsOptions): Promise<RouteNearbySuggestion[]> {
  const geometry = thinRouteGeometry(routeGeometry, 1.2);
  if (geometry.length < 2) return [];

  const catalog = await fetchCatalogLocationsForRouteSuggestions(geometry, radiusKm);
  const excluded = new Set(excludedIds);
  const dismissed = new Set(dismissedIds);
  const normalizedGoals = [...new Set(goals.filter((goal): goal is TripGoal => Boolean(GOAL_KEYWORDS[goal])))];

  const candidates = catalog.flatMap((place) => {
    if (!place?.id || excluded.has(place.id) || dismissed.has(place.id)) return [];
    const [lat, lng] = place.coordinates ?? [];
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return [];

    if (place.category === "lodging") return [];

    const distanceKm = typeof place.routeDistanceKm === "number"
      ? place.routeDistanceKm
      : distanceToRouteKm(place.coordinates, geometry);
    if (!Number.isFinite(distanceKm) || distanceKm > radiusKm) return [];

    const interest = interestScore(place, normalizedGoals, customWish);
    // With explicit interests, do not clutter the map with places that have no
    // relation to any selected category/wish. If no preferences exist, nearby
    // quality + distance still provide sensible suggestions.
    const hasExplicitPreferences = normalizedGoals.length > 0 || wishTokens(customWish).length > 0;
    if (hasExplicitPreferences && interest.score <= 0) return [];

    const distancePenalty = (distanceKm / Math.max(1, radiusKm)) * 1.8;
    return [{
      id: place.id,
      name: catalogDisplayName(place, locale),
      description: catalogDescription(place, locale),
      image: resolveCatalogImageSrc(place) || undefined,
      coordinates: place.coordinates,
      category: place.category,
      distanceKm,
      score: interest.score - distancePenalty,
      matchedGoals: interest.matchedGoals,
    } satisfies RouteNearbySuggestion];
  });

  candidates.sort((a, b) => {
    if (Math.abs(b.score - a.score) > 0.05) return b.score - a.score;
    return a.distanceKm - b.distanceKm;
  });

  return pickDistributedSuggestions(candidates, Math.max(1, Math.min(40, limit)));
}
