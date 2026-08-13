import type { GroupMessage, Trip, ChatAttachment } from "@/store/tripsStore";
import { useTripsStore } from "@/store/tripsStore";
import { generateRoute, type AIContext, type TravelRoute } from "@/lib/ai";
import { buildRouteUpdateCard } from "@/lib/alesyaCardAssets";
import type { AlesyaReply } from "@/lib/alesyaMessage";
import {
  checkWidgetReadiness,
  detectAlesyaIntent,
  isFoodAlongRouteRequest,
} from "@/lib/alesyaDialogue";
import { api } from "./apiClient";
import { matchCatalogLocationId, dispatchItineraryUpdated } from "./tripItineraryEvents";
import { buildRoutePlanFromPlaces } from "./tripLocationRouteSync";
import { addLocationSelection, saveTripRoute } from "@/hooks/useTripWorkspaceSections";

function collectPlacesForContext(trip: Trip): string[] {
  const names: string[] = [];
  for (const p of trip.route?.points ?? []) {
    if (p.name?.trim()) names.push(p.name.trim());
  }
  for (const p of trip.routePoints ?? []) {
    if (p.name?.trim() && !names.includes(p.name.trim())) names.push(p.name.trim());
  }
  for (const stop of trip.creationState?.routePlanning?.selectedRouteStops ?? []) {
    if (stop && typeof stop === "object") {
      const s = stop as { name?: string; title?: string };
      const n = s.name ?? s.title;
      if (n?.trim() && !names.includes(n.trim())) names.push(n.trim());
    }
  }
  return names.slice(0, 12);
}

export async function generateRouteForTrip(
  question: string,
  trip: Trip,
  messages: GroupMessage[]
): Promise<TravelRoute> {
  const history = messages.slice(-8).map((m) => ({
    role: m.type === "ai" ? ("assistant" as const) : ("user" as const),
    content: m.text,
  }));

  const memberCount = Math.max(
    trip.members?.length ?? 0,
    trip.participantIds?.length ?? 0,
    1
  );

  const context: AIContext = {
    tripId: trip.id,
    memberCount,
    startDate: trip.startDate ?? trip.creationState?.travelDates?.departureDate ?? undefined,
    endDate: trip.endDate ?? trip.creationState?.travelDates?.returnDate ?? undefined,
    departure: trip.creationState?.departureLocation?.label,
    preferredTransport: trip.creationState?.transport?.preferredTransport,
    budgetPlanned: trip.creationState?.budgetAmount ?? trip.totalBudget,
    budgetAmount: trip.creationState?.budgetAmount ?? trip.totalBudget,
    budgetCurrency: trip.creationState?.budgetCurrency ?? trip.currency ?? "BYN",
    group: {
      memberCount,
      startDate: trip.startDate ?? trip.creationState?.travelDates?.departureDate,
      endDate: trip.endDate ?? trip.creationState?.travelDates?.returnDate,
      description: trip.description || trip.note || undefined,
    },
    routePoints: collectPlacesForContext(trip),
    currentRoute: trip.route?.destination,
  };

  const hints = [
    question,
    trip.startDate && trip.endDate ? `Даты поездки: ${trip.startDate} — ${trip.endDate}` : "",
    trip.creationState?.departureLocation?.label
      ? `Отправление: ${trip.creationState.departureLocation.label}`
      : "",
    trip.creationState?.selectedTripGoal
      ? `Цель: ${trip.creationState.selectedTripGoal}`
      : "",
    trip.creationState?.customTripGoal?.trim()
      ? `Пожелание: ${trip.creationState.customTripGoal.trim()}`
      : "",
  ]
    .filter(Boolean)
    .join(". ");

  return generateRoute(hints, history, context);
}

/** Attach a real AI-built route card when the user asked for route planning. */
export async function attachRouteWidgetIfReady(
  reply: AlesyaReply,
  question: string,
  trip: Trip,
  messages: GroupMessage[]
): Promise<AlesyaReply> {
  const intent = detectAlesyaIntent(question);
  if (intent === "food" || isFoodAlongRouteRequest(question)) return reply;

  const readiness = checkWidgetReadiness(intent, question, trip, messages);
  if (intent !== "route" || !readiness.ready) return reply;

  try {
    const route = await generateRouteForTrip(question, trip, messages);
    if (!route.points?.length) return reply;

    const routeCard = buildRouteUpdateCard(trip.name, route);
    const otherAttachments = (reply.attachments ?? []).filter((a) => a.type !== "route-update");

    return {
      ...reply,
      attachments: [routeCard, ...otherAttachments],
    };
  } catch (err) {
    console.warn("[Alesya] route generation failed:", err);
    return reply;
  }
}

export type RouteStopPayload = {
  name: string;
  coordinates: [number, number];
  description?: string;
};

export type RouteInsertionPosition = number | "last";

export function encodeRouteStopsPayload(stops: RouteStopPayload[]): string {
  return JSON.stringify({ stops });
}

export function parseRouteStopsPayload(target: string): RouteStopPayload[] {
  if (!target) return [];
  if (target.startsWith("{")) {
    try {
      const parsed = JSON.parse(target) as { stops?: RouteStopPayload[] };
      return (parsed.stops ?? []).filter((s) => s.name?.trim() && Array.isArray(s.coordinates));
    } catch {
      return [];
    }
  }
  return [];
}

export function routeStopsFromAttachment(attachment: Extract<ChatAttachment, { type: "route-update" }>): RouteStopPayload[] {
  if (attachment.stops?.length) return attachment.stops;
  return [];
}

function hasValidCoordinates(stop: RouteStopPayload): boolean {
  const [lat, lng] = stop.coordinates;
  return Number.isFinite(lat) && Number.isFinite(lng) && !(lat === 0 && lng === 0);
}

async function resolveCatalogIdsForStops(stops: RouteStopPayload[]): Promise<Array<string | null>> {
  const ids: Array<string | null> = [];
  for (const stop of stops) {
    const candidates = [
      stop.name.trim(),
      stop.name.replace(/^замок\s+/i, "").trim(),
      stop.name.split(/\s+/)[0]?.trim() ?? "",
    ].filter((q, i, arr) => q.length >= 3 && arr.indexOf(q) === i);

    let matched: string | null = null;
    for (const query of candidates) {
      if (matched) break;
      try {
        const res = await api.get<{
          items?: Array<{ id: string; name: string; coordinates: [number, number] }>;
        }>(`/locations/catalog?q=${encodeURIComponent(query)}&limit=12`, { skipAuth: true });
        matched = matchCatalogLocationId(stop, res.items ?? []);
      } catch {
        // try next query variant
      }
    }
    ids.push(matched);
  }
  return ids;
}

function placementIndex(position: RouteInsertionPosition, remainingLength: number): number {
  return position === "last" ? remainingLength : Math.min(Math.max(0, position), remainingLength);
}

function normalizeRouteName(value: string): string {
  return value.toLowerCase().replace(/ё/g, "е").replace(/[^a-zа-я0-9]+/gi, " ").replace(/\s+/g, " ").trim();
}

async function reorderCatalogSelections(
  tripId: string,
  catalogIds: string[],
  position: RouteInsertionPosition
): Promise<void> {
  if (!catalogIds.length) return;
  const snapshot = await api.get<{
    selected?: Array<{ selectionId: string; id: string; revision: number }>;
  }>(`/trips/${tripId}/locations`);
  const selected = snapshot.selected ?? [];
  const targetIds = new Set(catalogIds);
  const moved = selected.filter((item) => targetIds.has(item.id));
  if (!moved.length) return;
  const remaining = selected.filter((item) => !targetIds.has(item.id));
  const index = placementIndex(position, remaining.length);
  const ordered = [...remaining.slice(0, index), ...moved, ...remaining.slice(index)];
  await api.post(`/trips/${tripId}/locations/selections/reorder`, {
    items: ordered.map((item) => ({ selection_id: item.selectionId, revision: item.revision })),
  });
}

async function reorderCustomRouteStops(
  tripId: string,
  stopNames: string[],
  position: RouteInsertionPosition
): Promise<void> {
  if (!stopNames.length) return;
  const route = await api.get<{
    stops?: Array<Record<string, unknown> & { id?: string; name?: string; day?: number; time?: string }>;
    legs?: Array<Record<string, unknown> & {
      from_stop_id?: string;
      fromStopId?: string;
      to_stop_id?: string;
      toStopId?: string;
      mode?: string;
      duration?: string;
      distance?: string;
    }>;
  }>(`/trips/${tripId}/route`);
  const currentStops = route.stops ?? [];
  if (currentStops.length < 2) return;

  const wanted = new Set(stopNames.map(normalizeRouteName));
  const movedIndexes = new Set<number>();
  for (let index = currentStops.length - 1; index >= 0 && movedIndexes.size < wanted.size; index -= 1) {
    const name = normalizeRouteName(String(currentStops[index]?.name ?? ""));
    if (wanted.has(name)) movedIndexes.add(index);
  }
  if (!movedIndexes.size) return;

  const moved = currentStops.filter((_, index) => movedIndexes.has(index));
  const remaining = currentStops.filter((_, index) => !movedIndexes.has(index));
  const index = placementIndex(position, remaining.length);
  const ordered = [...remaining.slice(0, index), ...moved, ...remaining.slice(index)];
  const schedule = currentStops.map((stop, stopIndex) => ({
    day: Number(stop.day) || 1,
    time: String(stop.time ?? `${String(9 + stopIndex).padStart(2, "0")}:00`),
  }));

  const existingLegs = route.legs ?? [];
  const legs = ordered.slice(0, -1).map((from, legIndex) => {
    const to = ordered[legIndex + 1]!;
    const fromId = String(from.id ?? "");
    const toId = String(to.id ?? "");
    const existing = existingLegs.find((leg) =>
      String(leg.from_stop_id ?? leg.fromStopId ?? "") === fromId &&
      String(leg.to_stop_id ?? leg.toStopId ?? "") === toId
    );
    return existing
      ? { ...existing, fromStopId: fromId, toStopId: toId, position: legIndex }
      : {
          fromStopId: fromId,
          toStopId: toId,
          mode: "drive",
          duration: "…",
          distance: "—",
          position: legIndex,
        };
  });

  await api.put(`/trips/${tripId}/route`, {
    stops: ordered.map((stop, stopIndex) => ({
      ...stop,
      day: schedule[stopIndex]?.day ?? 1,
      time: schedule[stopIndex]?.time ?? "12:00",
      show_start: stopIndex === 0,
      showStart: stopIndex === 0,
      position: stopIndex,
    })),
    legs,
  });
}

function reorderLocalRoutePoints<T extends { name: string }>(
  points: T[],
  stopNames: string[],
  position: RouteInsertionPosition
): T[] {
  const wanted = new Set(stopNames.map(normalizeRouteName));
  const moved = points.filter((point) => wanted.has(normalizeRouteName(point.name)));
  const remaining = points.filter((point) => !wanted.has(normalizeRouteName(point.name)));
  const index = placementIndex(position, remaining.length);
  return [...remaining.slice(0, index), ...moved, ...remaining.slice(index)];
}

/** Persist Alesya route card stops to backend + align client store. */
export async function applyAlesyaRouteToTrip(
  tripId: string,
  stops: RouteStopPayload[],
  position?: RouteInsertionPosition
): Promise<void> {
  const validStops = stops.filter(hasValidCoordinates);
  if (validStops.length === 0) throw new Error("No executable route stops with valid coordinates");

  const catalogIds = await resolveCatalogIdsForStops(validStops);

  for (const catalogId of catalogIds.filter((id): id is string => Boolean(id))) {
    await addLocationSelection(tripId, catalogId, "alesya");
  }
  if (position !== undefined) {
    await reorderCatalogSelections(
      tripId,
      catalogIds.filter((id): id is string => Boolean(id)),
      position
    );
  }

  const customStops = validStops.filter((_, index) => !catalogIds[index]);
  if (customStops.length) {
    try {
      const current = await api.get<{ stops?: Array<Record<string, unknown>>; legs?: unknown[] }>(
        `/trips/${tripId}/route`
      );
      const currentStops = current.stops ?? [];
      const lastDay = currentStops.length
        ? Math.max(...currentStops.map((stop) => Number(stop.day) || 1))
        : 1;
      await api.put(`/trips/${tripId}/route`, {
        stops: [
          ...currentStops,
          ...customStops.map((stop, index) => ({
            day: lastDay,
            time: `${String(12 + index).padStart(2, "0")}:00`,
            name: stop.name,
            description: stop.description ?? "",
            coordinates: stop.coordinates,
            show_start: false,
            stop_type: "custom",
            type: "custom",
          })),
        ],
        legs: current.legs ?? [],
      });
    } catch {
      const existing = useTripsStore.getState().trips.find((item) => item.id === tripId)?.routePoints ?? [];
      const places = [
        ...existing.map((point) => ({
          id: point.id,
          name: point.name,
          description: point.description ?? "",
          coordinates: point.coordinates,
        })),
        ...customStops.map((stop, index) => ({
          id: `alesya-${Date.now()}-${index}`,
          name: stop.name,
          description: stop.description ?? "",
          coordinates: stop.coordinates,
        })),
      ];
      const plan = buildRoutePlanFromPlaces(places, Math.max(places.length, 3));
      await saveTripRoute(tripId, plan);
    }
    if (position !== undefined) {
      await reorderCustomRouteStops(tripId, customStops.map((stop) => stop.name), position);
    }
  }

  const existingPoints = useTripsStore.getState().trips.find((item) => item.id === tripId)?.routePoints ?? [];
  const nextPoints = [...existingPoints];
  validStops.forEach((stop, index) => {
    if (nextPoints.some((point) => point.name.toLowerCase() === stop.name.toLowerCase())) return;
    nextPoints.push({
      id: catalogIds[index] ?? `alesya-${Date.now()}-${index}`,
      name: stop.name,
      coordinates: stop.coordinates,
      description: stop.description ?? "",
      estimatedTime: "",
    });
  });
  useTripsStore.getState().setRoutePoints(
    tripId,
    position === undefined
      ? nextPoints
      : reorderLocalRoutePoints(nextPoints, validStops.map((stop) => stop.name), position)
  );

  dispatchItineraryUpdated(tripId);
}
