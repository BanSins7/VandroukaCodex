import type { GroupMessage, Trip } from "@/store/tripsStore";
import type { ChatAttachment } from "@/store/tripsStore";
import { generateRoute, type AIContext, type TravelRoute } from "@/lib/groq";
import { buildRouteUpdateCard } from "@/lib/alesyaCardAssets";
import type { AlesyaReply } from "@/lib/alesyaMessage";
import {
  checkWidgetReadiness,
  detectAlesyaIntent,
} from "@/lib/alesyaDialogue";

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
  return target
    .split("|")
    .map((name) => name.trim())
    .filter(Boolean)
    .map((name) => ({ name, coordinates: [53.9, 27.56] as [number, number] }));
}

export function routeStopsFromAttachment(attachment: Extract<ChatAttachment, { type: "route-update" }>): RouteStopPayload[] {
  if (attachment.stops?.length) return attachment.stops;
  return attachment.points.map((name) => ({
    name,
    coordinates: [53.9, 27.56] as [number, number],
  }));
}
