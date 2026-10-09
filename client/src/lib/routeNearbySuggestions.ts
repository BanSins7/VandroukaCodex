import type { TripGoal } from "@/onboarding/onboardingTypes";
import type { AppEvent } from "@/landing/data/eventsData";
import type { CatalogLocation } from "@/types/tripLocationsCatalog";
import {
  catalogDescription,
  catalogDisplayName,
  fetchCatalogLocationsForRouteSuggestions,
} from "@/lib/catalogLocations";
import { resolveCatalogImageSrc } from "@/lib/catalogPhoto";

const EARTH_RADIUS_KM = 6371.0088;
const DEFAULT_ROUTE_RADIUS_KM = 10;
const DEFAULT_SUGGESTION_LIMIT = 5;
const HARD_SUGGESTION_LIMIT = 5;
const ROUTE_GEOMETRY_THINNING_KM = 0.65;
const MIN_SUGGESTION_SPACING_KM = 0.8;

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

export interface RouteCorridorSegment {
  legId: string;
  fromStopId: string;
  toStopId: string;
  points: [number, number][];
}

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
  routeProgressKm: number;
  routeProgressRatio: number;
  nearestLegId: string;
  anchorFromStopId: string;
  anchorToStopId: string;
  kind?: "place" | "event";
  eventDateLabel?: string;
  eventStartDate?: string | null;
  eventEndDate?: string | null;
  eventTime?: string | null;
  eventSourceYear?: number;
}

export interface BuildRouteNearbySuggestionsOptions {
  routeSegments: RouteCorridorSegment[];
  goals: TripGoal[];
  customWish: string;
  locale: string;
  excludedIds?: Iterable<string>;
  dismissedIds?: Iterable<string>;
  radiusKm?: number;
  limit?: number;
}

interface SegmentProjection {
  distanceKm: number;
  t: number;
}

interface RouteProjection {
  distanceKm: number;
  progressKm: number;
  progressRatio: number;
  segment: RouteCorridorSegment;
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

function pointToSegmentProjection(
  point: [number, number],
  start: [number, number],
  end: [number, number],
): SegmentProjection {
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
  if (denominator <= Number.EPSILON) {
    return { distanceKm: Math.hypot(a.x, a.y), t: 0 };
  }

  const t = Math.max(0, Math.min(1, (-(a.x * abX + a.y * abY)) / denominator));
  const nearestX = a.x + t * abX;
  const nearestY = a.y + t * abY;
  return { distanceKm: Math.hypot(nearestX, nearestY), t };
}

function routeSegmentLengthKm(points: [number, number][]): number {
  let total = 0;
  for (let index = 0; index < points.length - 1; index += 1) {
    total += haversineDistanceKm(points[index]!, points[index + 1]!);
  }
  return total;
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

export function thinRouteSegments(
  segments: RouteCorridorSegment[],
  minSpacingKm = ROUTE_GEOMETRY_THINNING_KM,
): RouteCorridorSegment[] {
  return segments.flatMap((segment) => {
    const points = thinRouteGeometry(segment.points, minSpacingKm);
    return points.length >= 2 ? [{ ...segment, points }] : [];
  });
}

export function distanceToRouteKm(
  point: [number, number],
  routeGeometry: [number, number][],
): number {
  if (routeGeometry.length === 0) return Number.POSITIVE_INFINITY;
  if (routeGeometry.length === 1) return haversineDistanceKm(point, routeGeometry[0]!);

  let best = Number.POSITIVE_INFINITY;
  for (let index = 0; index < routeGeometry.length - 1; index += 1) {
    const distance = pointToSegmentProjection(point, routeGeometry[index]!, routeGeometry[index + 1]!).distanceKm;
    if (distance < best) best = distance;
    if (best < 0.05) break;
  }
  return best;
}

function projectPointToRoute(
  point: [number, number],
  routeSegments: RouteCorridorSegment[],
): RouteProjection | null {
  const segmentLengths = routeSegments.map((segment) => routeSegmentLengthKm(segment.points));
  const totalRouteKm = segmentLengths.reduce((sum, length) => sum + length, 0);
  if (totalRouteKm <= 0) return null;

  let best: RouteProjection | null = null;
  let routeOffsetKm = 0;

  for (let segmentIndex = 0; segmentIndex < routeSegments.length; segmentIndex += 1) {
    const segment = routeSegments[segmentIndex]!;
    let withinSegmentKm = 0;

    for (let pointIndex = 0; pointIndex < segment.points.length - 1; pointIndex += 1) {
      const start = segment.points[pointIndex]!;
      const end = segment.points[pointIndex + 1]!;
      const edgeLengthKm = haversineDistanceKm(start, end);
      const projection = pointToSegmentProjection(point, start, end);
      const progressKm = routeOffsetKm + withinSegmentKm + edgeLengthKm * projection.t;
      const candidate: RouteProjection = {
        distanceKm: projection.distanceKm,
        progressKm,
        progressRatio: Math.max(0, Math.min(1, progressKm / totalRouteKm)),
        segment,
      };

      if (!best || candidate.distanceKm < best.distanceKm) best = candidate;
      withinSegmentKm += edgeLengthKm;
    }

    routeOffsetKm += segmentLengths[segmentIndex] ?? 0;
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
  customWishTokens: string[],
): {
  score: number;
  matchedGoals: TripGoal[];
  preferenceMatched: boolean;
} {
  const text = normalizedSearchText(place);
  const matchedGoals: TripGoal[] = [];
  let relevanceScore = 0;

  for (const goal of goals) {
    let matched = false;
    const category = GOAL_CATEGORY[goal];
    if (category && place.category === category) {
      relevanceScore += 4;
      matched = true;
    }
    const keywordMatches = GOAL_KEYWORDS[goal].filter((keyword) => text.includes(keyword)).length;
    if (keywordMatches > 0) {
      relevanceScore += Math.min(4, keywordMatches * 1.4);
      matched = true;
    }
    if (matched) matchedGoals.push(goal);
  }

  const matchedWishTokens = customWishTokens.filter((token) => text.includes(token)).length;
  if (matchedWishTokens > 0) relevanceScore += Math.min(6, matchedWishTokens * 1.5);

  let qualityScore = 0;
  if (place.unescoStatus === "world-heritage") qualityScore += 1.2;
  else if (place.unescoStatus === "tentative") qualityScore += 0.6;
  if (place.alesyaEnabled) qualityScore += 0.35;
  if (typeof place.rating === "number" && Number.isFinite(place.rating)) {
    qualityScore += Math.max(0, Math.min(1, place.rating / 5));
  }

  const hasExplicitPreferences = goals.length > 0 || customWishTokens.length > 0;
  const preferenceMatched = matchedGoals.length > 0 || matchedWishTokens > 0;

  // For old trips without preferences, quality is enough to produce useful
  // corridor suggestions. With preferences, quality may rank a match higher,
  // but it can never turn a non-match into a recommendation.
  if (!hasExplicitPreferences) relevanceScore += 2;

  return {
    score: relevanceScore + qualityScore,
    matchedGoals,
    preferenceMatched,
  };
}

function isFarEnoughFromSelected(
  suggestion: RouteNearbySuggestion,
  selected: RouteNearbySuggestion[],
): boolean {
  return selected.every(
    (current) => haversineDistanceKm(current.coordinates, suggestion.coordinates) >= MIN_SUGGESTION_SPACING_KM,
  );
}

function pickDistributedSuggestions(
  suggestions: RouteNearbySuggestion[],
  limit: number,
): RouteNearbySuggestion[] {
  if (suggestions.length <= limit) {
    return [...suggestions].sort((a, b) => a.routeProgressRatio - b.routeProgressRatio);
  }

  const selected: RouteNearbySuggestion[] = [];
  const selectedIds = new Set<string>();
  const bucketCount = Math.max(1, Math.min(limit, suggestions.length));

  // First pass: one strong recommendation from each equal part of the route.
  // This prevents a dense city near one end from consuming all five markers.
  for (let bucket = 0; bucket < bucketCount; bucket += 1) {
    const start = bucket / bucketCount;
    const end = (bucket + 1) / bucketCount;
    const center = (start + end) / 2;
    const inBucket = suggestions
      .filter((item) => {
        const ratio = item.routeProgressRatio;
        return ratio >= start && (bucket === bucketCount - 1 ? ratio <= end : ratio < end);
      })
      .filter((item) => !selectedIds.has(item.id))
      .filter((item) => isFarEnoughFromSelected(item, selected))
      .sort((a, b) => {
        const aValue = a.score - Math.abs(a.routeProgressRatio - center) * 1.5;
        const bValue = b.score - Math.abs(b.routeProgressRatio - center) * 1.5;
        if (Math.abs(bValue - aValue) > 0.05) return bValue - aValue;
        return a.distanceKm - b.distanceKm;
      });

    const picked = inBucket[0];
    if (!picked) continue;
    selected.push(picked);
    selectedIds.add(picked.id);
  }

  // Empty route buckets are filled by the candidate furthest along the route
  // from already selected markers, with relevance/quality as the tie breaker.
  while (selected.length < limit) {
    const remaining = suggestions
      .filter((item) => !selectedIds.has(item.id))
      .filter((item) => isFarEnoughFromSelected(item, selected));
    if (remaining.length === 0) break;

    remaining.sort((a, b) => {
      const aCoverage = selected.length === 0
        ? 1
        : Math.min(...selected.map((item) => Math.abs(item.routeProgressRatio - a.routeProgressRatio)));
      const bCoverage = selected.length === 0
        ? 1
        : Math.min(...selected.map((item) => Math.abs(item.routeProgressRatio - b.routeProgressRatio)));
      if (Math.abs(bCoverage - aCoverage) > 0.01) return bCoverage - aCoverage;
      if (Math.abs(b.score - a.score) > 0.05) return b.score - a.score;
      return a.distanceKm - b.distanceKm;
    });

    const picked = remaining[0]!;
    selected.push(picked);
    selectedIds.add(picked.id);
  }

  return selected.sort((a, b) => a.routeProgressRatio - b.routeProgressRatio);
}

export async function buildRouteNearbySuggestions({
  routeSegments,
  goals,
  customWish,
  locale,
  excludedIds = [],
  dismissedIds = [],
  radiusKm = DEFAULT_ROUTE_RADIUS_KM,
  limit = DEFAULT_SUGGESTION_LIMIT,
}: BuildRouteNearbySuggestionsOptions): Promise<RouteNearbySuggestion[]> {
  // Thin every real leg independently. Never flatten legs into one polyline:
  // flattening creates fake straight-line bridges when a leg is unavailable or
  // intentionally excluded (for example a flight).
  const corridor = thinRouteSegments(routeSegments, 1.2);
  if (corridor.length === 0) return [];

  const catalog = await fetchCatalogLocationsForRouteSuggestions(corridor, radiusKm);
  const excluded = new Set(excludedIds);
  const dismissed = new Set(dismissedIds);
  const normalizedGoals = [...new Set(goals.filter((goal): goal is TripGoal => Boolean(GOAL_KEYWORDS[goal])))];
  const customWishTokens = wishTokens(customWish);
  const hasExplicitPreferences = normalizedGoals.length > 0 || customWishTokens.length > 0;

  const candidates = catalog.flatMap((place) => {
    if (!place?.id || excluded.has(place.id) || dismissed.has(place.id)) return [];
    const [lat, lng] = place.coordinates ?? [];
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return [];
    if (place.category === "lodging") return [];

    const projection = projectPointToRoute(place.coordinates, corridor);
    if (!projection || !Number.isFinite(projection.distanceKm) || projection.distanceKm > radiusKm) return [];

    const interest = interestScore(place, normalizedGoals, customWishTokens);
    if (hasExplicitPreferences && !interest.preferenceMatched) return [];

    const distancePenalty = (projection.distanceKm / Math.max(1, radiusKm)) * 1.8;
    return [{
      id: place.id,
      name: catalogDisplayName(place, locale),
      description: catalogDescription(place, locale),
      image: resolveCatalogImageSrc(place) || undefined,
      coordinates: place.coordinates,
      category: place.category,
      distanceKm: projection.distanceKm,
      score: interest.score - distancePenalty,
      matchedGoals: interest.matchedGoals,
      routeProgressKm: projection.progressKm,
      routeProgressRatio: projection.progressRatio,
      nearestLegId: projection.segment.legId,
      anchorFromStopId: projection.segment.fromStopId,
      anchorToStopId: projection.segment.toStopId,
    } satisfies RouteNearbySuggestion];
  });

  candidates.sort((a, b) => {
    if (Math.abs(b.score - a.score) > 0.05) return b.score - a.score;
    return a.distanceKm - b.distanceKm;
  });

  const resolvedLimit = Math.max(1, Math.min(HARD_SUGGESTION_LIMIT, limit));
  return pickDistributedSuggestions(candidates, resolvedLimit);
}

export interface BuildRouteEventSuggestionsOptions {
  routeSegments: RouteCorridorSegment[];
  events: AppEvent[];
  tripStartDate?: string | null;
  tripEndDate?: string | null;
  excludedIds?: Iterable<string>;
  radiusKm?: number;
  limit?: number;
}

function parseIsoDay(value: string | null | undefined): Date | null {
  if (!value || !/^\d{4}-\d{2}-\d{2}/.test(value)) return null;
  const date = new Date(`${value.slice(0, 10)}T12:00:00`);
  return Number.isFinite(date.getTime()) ? date : null;
}

export function eventMatchesTripDateRange(
  event: AppEvent,
  tripStartDate?: string | null,
  tripEndDate?: string | null,
): boolean {
  const eventStart = parseIsoDay(event.eventDate);
  if (!eventStart) return false;
  const eventEnd = parseIsoDay(event.eventEndDate) ?? eventStart;
  const tripStart = parseIsoDay(tripStartDate);
  const tripEnd = parseIsoDay(tripEndDate) ?? tripStart;
  if (!tripStart || !tripEnd) return false;

  const eventLower = Math.min(eventStart.getTime(), eventEnd.getTime());
  const eventUpper = Math.max(eventStart.getTime(), eventEnd.getTime());
  const tripLower = Math.min(tripStart.getTime(), tripEnd.getTime());
  const tripUpper = Math.max(tripStart.getTime(), tripEnd.getTime());

  // The verified source contains historical dates. Never project a 2024 event
  // into a later year merely because month/day match: that would present an
  // unverified future edition as real. Alesya may still answer about the
  // historical event and always sees sourceYear.
  return eventLower <= tripUpper && eventUpper >= tripLower;
}

export function buildRouteEventSuggestions({
  routeSegments,
  events,
  tripStartDate,
  tripEndDate,
  excludedIds = [],
  radiusKm = DEFAULT_ROUTE_RADIUS_KM,
  limit = 12,
}: BuildRouteEventSuggestionsOptions): RouteNearbySuggestion[] {
  const corridor = thinRouteSegments(routeSegments, 1.2);
  if (!corridor.length || !tripStartDate) return [];
  const excluded = new Set(excludedIds);

  return events
    .flatMap((event) => {
      if (!event?.id || excluded.has(event.id) || event.status === "draft") return [];
      if (!eventMatchesTripDateRange(event, tripStartDate, tripEndDate)) return [];
      if (event.latitude == null || event.longitude == null) return [];
      const lat = Number(event.latitude);
      const lng = Number(event.longitude);
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) return [];
      const coordinates: [number, number] = [lat, lng];
      const projection = projectPointToRoute(coordinates, corridor);
      if (!projection || projection.distanceKm > radiusKm) return [];
      const dateBits = [event.dateLabel, event.eventTime].filter(Boolean).join(" · ");
      const description = [dateBits ? `Событие: ${dateBits}.` : "Событие.", event.description].filter(Boolean).join(" ");
      return [{
        id: event.id,
        name: event.title,
        description,
        image: event.image || undefined,
        coordinates,
        category: "event",
        kind: "event",
        eventDateLabel: event.dateLabel,
        eventStartDate: event.eventDate,
        eventEndDate: event.eventEndDate,
        eventTime: event.eventTime,
        eventSourceYear: event.sourceYear,
        distanceKm: projection.distanceKm,
        score: 100 - projection.distanceKm,
        matchedGoals: [],
        routeProgressKm: projection.progressKm,
        routeProgressRatio: projection.progressRatio,
        nearestLegId: projection.segment.legId,
        anchorFromStopId: projection.segment.fromStopId,
        anchorToStopId: projection.segment.toStopId,
      } satisfies RouteNearbySuggestion];
    })
    .sort((left, right) => left.routeProgressRatio - right.routeProgressRatio || left.distanceKm - right.distanceKm)
    .slice(0, Math.max(1, Math.min(12, limit)));
}
