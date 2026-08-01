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
import { saveLocationSelections, saveTripRoute } from "@/hooks/useTripWorkspaceSections";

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

async function resolveCatalogIdsForStops(stops: RouteStopPayload[]): Promise<string[]> {
  const ids: string[] = [];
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
    if (matched && !ids.includes(matched)) ids.push(matched);
  }
  return ids;
}

/** Persist Alesya route card stops to backend + align client store. */
export async function applyAlesyaRouteToTrip(tripId: string, stops: RouteStopPayload[]): Promise<void> {
  const validStops = stops.filter(hasValidCoordinates);
  if (validStops.length === 0) throw new Error("No executable route stops with valid coordinates");

  const catalogIds = await resolveCatalogIdsForStops(validStops);

  if (catalogIds.length === validStops.length) {
    await saveLocationSelections(tripId, catalogIds, "alesya");
  } else {
    const places = validStops.map((stop, index) => ({
      id: catalogIds[index] ?? `alesya-${index}`,
      name: stop.name,
      description: stop.description ?? "",
      coordinates: stop.coordinates,
    }));
    const plan = buildRoutePlanFromPlaces(places, Math.max(places.length, 3));
    await saveTripRoute(tripId, plan);
  }

  useTripsStore.getState().setRoutePoints(
    tripId,
    validStops.map((stop, index) => ({
      id: catalogIds[index] ?? `alesya-${index}`,
      name: stop.name,
      coordinates: stop.coordinates,
      description: stop.description ?? "",
      estimatedTime: "",
    }))
  );

  dispatchItineraryUpdated(tripId);
}
