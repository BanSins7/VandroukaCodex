/** Rules for changing a route: order, legs, times and names. No React, no requests. */
import type { TFunction } from "i18next";
import { arrayMove } from "@dnd-kit/sortable";
import { catalogCleanName } from "@/lib/catalogLocations";
import { ORIGIN_STOP_ID } from "@/lib/routeLegRouting";
import { haversineDistanceKm, type RouteNearbySuggestion } from "@/lib/routeNearbySuggestions";
import type { TripGoal } from "@/onboarding/onboardingTypes";
import type { RouteLeg, RouteStop } from "@/types/tripRoute";

const VALID_TRIP_GOALS = new Set<TripGoal>([
  "gastro",
  "castles",
  "nature",
  "active",
  "culture",
  "family",
]);

export function normalizeTripGoals(values: Array<string | null | undefined>): TripGoal[] {
  return [...new Set(values.filter((value): value is TripGoal => Boolean(value && VALID_TRIP_GOALS.has(value as TripGoal))))];
}

function isPrimaryRouteStop(stop: RouteStop): boolean {
  return stop.id !== ORIGIN_STOP_ID
    && stop.type !== "free-day"
    && stop.type !== "accommodation"
    && stop.type !== "restaurant";
}

export function suggestionInsertionPlacement(
  currentStops: RouteStop[],
  suggestion: RouteNearbySuggestion,
): { stopIndex: number; selectionPosition: number } {
  const primary = currentStops
    .map((stop, index) => ({ stop, index }))
    .filter(({ stop }) => isPrimaryRouteStop(stop));

  if (primary.length === 0) return { stopIndex: currentStops.length, selectionPosition: 0 };

  const anchorIndex = currentStops.findIndex((stop) => stop.id === suggestion.anchorFromStopId);
  if (anchorIndex >= 0) {
    const selectionPosition = primary.filter(({ index }) => index <= anchorIndex).length;
    const nextPrimary = primary.find(({ index }) => index > anchorIndex);
    return {
      stopIndex: nextPrimary?.index ?? currentStops.length,
      selectionPosition,
    };
  }

  // Fallback for a stale/missing leg anchor: insert where the additional
  // straight-line detour is smallest. This is deterministic and much safer
  // than "nearest stop + 1", which can append a mid-route place to the end.
  let bestPosition = 0;
  let bestCost = Number.POSITIVE_INFINITY;
  for (let position = 0; position <= primary.length; position += 1) {
    let cost = 0;
    if (position === 0) {
      cost = haversineDistanceKm(suggestion.coordinates, primary[0]!.stop.coordinates);
    } else if (position === primary.length) {
      cost = haversineDistanceKm(primary[primary.length - 1]!.stop.coordinates, suggestion.coordinates);
    } else {
      const before = primary[position - 1]!.stop.coordinates;
      const after = primary[position]!.stop.coordinates;
      cost = haversineDistanceKm(before, suggestion.coordinates)
        + haversineDistanceKm(suggestion.coordinates, after)
        - haversineDistanceKm(before, after);
    }
    if (cost < bestCost) {
      bestCost = cost;
      bestPosition = position;
    }
  }

  return {
    stopIndex: bestPosition >= primary.length ? currentStops.length : primary[bestPosition]!.index,
    selectionPosition: bestPosition,
  };
}

export function rebuildLegsForStops(nextStops: RouteStop[], currentLegs: RouteLeg[]): RouteLeg[] {
  const legByPair = new Map(currentLegs.map((leg) => [`${leg.fromStopId}:${leg.toStopId}`, leg]));
  return nextStops.slice(0, -1).map((stop, index) => {
    const next = nextStops[index + 1]!;
    const existing = legByPair.get(`${stop.id}:${next.id}`);
    return {
      id: existing?.id ?? `route-leg-${stop.id}-${next.id}`,
      fromStopId: stop.id,
      toStopId: next.id,
      mode: existing?.mode ?? currentLegs[Math.min(index, Math.max(0, currentLegs.length - 1))]?.mode ?? "drive",
      duration: existing?.duration ?? "—",
      distance: existing?.distance ?? "—",
      via: existing?.via,
      bookedBookingId: existing?.bookedBookingId,
    };
  });
}

export function reorderStopsIntoExistingSchedule(
  currentStops: RouteStop[],
  activeId: string,
  overId: string,
): RouteStop[] | null {
  const oldIndex = currentStops.findIndex((stop) => stop.id === activeId);
  const newIndex = currentStops.findIndex((stop) => stop.id === overId);
  if (oldIndex < 0 || newIndex < 0 || oldIndex === newIndex) return null;
  const activeStop = currentStops[oldIndex];
  const overStop = currentStops[newIndex];
  if (!activeStop || !overStop || activeStop.type === "free-day" || overStop.type === "free-day") return null;

  // Moving a route point means moving it into the destination schedule slot,
  // not carrying its old day/time to a different place in the route. This
  // keeps route order and calendar chronology identical after the server
  // rebuilds the calendar from the direct route write.
  const scheduleSlots = currentStops.map((stop) => ({ day: stop.day, time: stop.time }));
  return arrayMove(currentStops, oldIndex, newIndex).map((stop, index) => ({
    ...stop,
    day: scheduleSlots[index]?.day ?? stop.day,
    time: scheduleSlots[index]?.time ?? stop.time,
    showStart: index === 0,
  }));
}

export function formatDayTime(
  day: number,
  time: string,
  t: (key: string, options?: Record<string, unknown>) => string
) {
  return t("tripWorkspace.route.dayTime", { day, time });
}

function formatStopCostRange(stop: RouteStop): string {
  if (!stop.cost) return "—";
  const { minAmount, maxAmount, amount, currency } = stop.cost;
  return minAmount != null && maxAmount != null
    ? `${minAmount}–${maxAmount} ${currency}`
    : `${amount} ${currency}`;
}

export function isWalkingDistanceLeg(leg: Pick<RouteLeg, "duration" | "distance">): boolean {
  const duration = leg.duration.trim().toLowerCase();
  const distance = leg.distance.trim().toLowerCase();
  return /^(?:≈\s*)?0(?:[.,]0+)?\s*(?:мин|min|хв|分钟)\b/iu.test(duration) ||
    /^0(?:[.,]0+)?\s*(?:м|m|метр|米)\b/iu.test(distance);
}

function cleanRouteStopName(stop: RouteStop, t: TFunction): RouteStop {
  const cleanName = catalogCleanName(stop.name, stop.id);
  if (!stop.requiresUserChoice || stop.source !== "external-search") {
    return { ...stop, name: cleanName };
  }

  const persistedArea = cleanName.match(/\bnear\s+(.+)$/i)?.[1]?.trim();
  const area = stop.city?.trim() || stop.region?.trim() || persistedArea || t("tripWorkspace.route.servicePlaceholders.routeArea");
  const isAccommodation = stop.type === "accommodation";
  const isLunch = stop.tags.some((tag) => tag.id === "lunch");
  const nameKey = isAccommodation
    ? "tripWorkspace.route.servicePlaceholders.accommodationName"
    : isLunch
      ? "tripWorkspace.route.servicePlaceholders.lunchName"
      : "tripWorkspace.route.servicePlaceholders.dinnerName";
  const descriptionKey = isAccommodation
    ? "tripWorkspace.route.servicePlaceholders.accommodationDescription"
    : "tripWorkspace.route.servicePlaceholders.mealDescription";

  return {
    ...stop,
    name: t(nameKey, { area }),
    description: t(descriptionKey, { area, range: formatStopCostRange(stop) }),
  };
}

export function cleanRouteStops(stops: RouteStop[], t: TFunction): RouteStop[] {
  return stops.map((stop) => cleanRouteStopName(stop, t));
}

function parseClockMinutes(value: string): number | null {
  const match = value.trim().match(/^(\d{1,2}):(\d{2})$/);
  if (!match) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (!Number.isInteger(hours) || !Number.isInteger(minutes)) return null;
  if (hours < 0 || hours > 23 || minutes < 0 || minutes > 59) return null;
  return hours * 60 + minutes;
}

export function stopChronologyValue(stop: RouteStop, timeOverride?: string): number | null {
  const minutes = parseClockMinutes(timeOverride ?? stop.time);
  if (minutes == null) return null;
  return stop.day * 24 * 60 + minutes;
}

/** Places and events that are already in the route or selected for the trip. */
export function placeIdsInRoute(stops: RouteStop[], selected: Array<{ id: string }>): string[] {
  const ids = new Set<string>();
  for (const stop of stops) {
    ids.add(stop.id);
    if (stop.id.startsWith("route-event-")) ids.add(stop.id.slice("route-event-".length));
    for (const tag of stop.tags ?? []) {
      if (typeof tag?.id === "string" && tag.id.startsWith("route-event:")) ids.add(tag.id.slice("route-event:".length));
    }
    if (stop.placeId) ids.add(stop.placeId);
    if (stop.place_id) ids.add(stop.place_id);
  }
  for (const selection of selected) ids.add(selection.id);
  return [...ids];
}
