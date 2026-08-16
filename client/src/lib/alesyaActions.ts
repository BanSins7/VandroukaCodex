import type { Trip } from "@/store/tripsStore";
import { useTripsStore } from "@/store/tripsStore";
import { applyAlesyaRouteToTrip, type RouteStopPayload } from "./alesyaRouteReply";
import { api } from "./apiClient";
import { ALESYA_BUDGET_MAX_BYN, ALESYA_BUDGET_MIN_BYN } from "@/lib/alesyaBudgetGuard";
import { validateAlesyaAction } from "@/lib/alesyaPolicy";

export type AlesyaActionType =
  | "add-stop"
  | "add-transit-stop"
  | "remove-stop"
  | "set-dates"
  | "set-budget"
  | "set-transport"
  | "set-departure"
  | "rebuild-route";

export interface AlesyaAction {
  type: AlesyaActionType;
  payload: Record<string, unknown>;
  requiresConfirmation?: boolean;
}

export interface AlesyaActionResult {
  action: AlesyaAction;
  success: boolean;
  error?: string;
}

export interface ExtractedActions {
  actions: AlesyaAction[];
  truncated: boolean;
}

const ACTION_FULL_RE = /<!--\s*ACTION:\s*(\{[\s\S]*?\})\s*-->/g;
const ACTION_UNCLOSED_RE = /<!--\s*ACTION:\s*\{[\s\S]*$/;

/**
 * Extracts hidden action blocks from AI reply.
 * Format: <!-- ACTION: {"type":"add-stop","payload":{"name":"Мирский замок",...}} -->
 * Returns `truncated: true` if the text ends with an unclosed ACTION block (model output cut off).
 */
export function extractAlesyaActions(replyText: string): ExtractedActions {
  const actions: AlesyaAction[] = [];
  let match: RegExpExecArray | null;
  const regex = new RegExp(ACTION_FULL_RE.source, "g");
  while ((match = regex.exec(replyText)) !== null) {
    try {
      const parsed = JSON.parse(match[1]);
      const validation = validateAlesyaAction(parsed);
      if (validation.valid) {
        actions.push(validation.normalized as AlesyaAction);
      }
    } catch {
      // skip malformed action
    }
  }

  // Anything left after stripping closed tags that still looks like the start of an ACTION
  // means the model was truncated mid-JSON.
  const residual = replyText.replace(ACTION_FULL_RE, "");
  const truncated = ACTION_UNCLOSED_RE.test(residual);

  return { actions, truncated };
}

/**
 * Strips ACTION blocks from reply so user doesn't see them.
 * Also removes any unclosed `<!-- ACTION: {...` tail (truncated mid-stream).
 */
export function stripActionsFromReply(replyText: string): string {
  return replyText
    .replace(ACTION_FULL_RE, "")
    .replace(ACTION_UNCLOSED_RE, "")
    .trim();
}

function normalizeCoordinates(
  coord: unknown
): [number, number] | null {
  if (
    Array.isArray(coord) &&
    coord.length === 2 &&
    typeof coord[0] === "number" &&
    typeof coord[1] === "number" &&
    Number.isFinite(coord[0]) &&
    Number.isFinite(coord[1])
  ) {
    return [coord[0], coord[1]];
  }
  return null;
}

async function appendCustomRouteStop(
  tripId: string,
  stop: { name: string; coordinates: [number, number]; description?: string; type?: string }
): Promise<void> {
  const route = await api.get<{
    stops: Array<{
      id?: string;
      day: number;
      time: string;
      name: string;
      description?: string;
      coordinates?: [number, number];
      lat?: number;
      lng?: number;
      image?: string;
      tags?: unknown[];
      show_start?: boolean;
      showStart?: boolean;
      position?: number;
      stop_type?: string;
      type?: string;
    }>;
    legs: unknown[];
  }>(`/trips/${tripId}/route`);

  const day = route.stops.length > 0 ? Math.max(...route.stops.map((s) => Number(s.day) || 1)) : 1;
  const newStop = {
    day,
    time: "12:00",
    name: stop.name,
    description: stop.description ?? "",
    coordinates: stop.coordinates,
    show_start: false,
    stop_type: stop.type ?? "custom",
    type: stop.type ?? "custom",
  };

  await api.put(`/trips/${tripId}/route`, {
    stops: [...route.stops, newStop],
    legs: route.legs ?? [],
  });
}

export async function executeAlesyaAction(
  action: AlesyaAction,
  trip: Trip
): Promise<AlesyaActionResult> {
  const tripId = trip.id;

  const validation = validateAlesyaAction(action);
  if ("reason" in validation) return { action, success: false, error: validation.reason };
  action = validation.normalized as AlesyaAction;

  try {
    switch (action.type) {
      case "add-stop": {
        const name = String(action.payload.name ?? action.payload.title ?? "").trim();
        if (!name) return { action, success: false, error: "No stop name" };

        const coords = normalizeCoordinates(action.payload.coordinates ?? action.payload.coords);
        if (!coords || (coords[0] === 0 && coords[1] === 0)) {
          return { action, success: false, error: "No valid coordinates for stop" };
        }

        const stop: RouteStopPayload = {
          name,
          catalogId: String(action.payload.catalogId ?? "").trim() || undefined,
          coordinates: coords,
          description: String(action.payload.description ?? "").trim() || undefined,
        };

        const rawPosition = action.payload.position;
        const position = rawPosition === "last"
          ? "last"
          : typeof rawPosition === "number" && Number.isInteger(rawPosition) && rawPosition >= 0
            ? rawPosition
            : undefined;
        await applyAlesyaRouteToTrip(tripId, [stop], position);
        return { action, success: true };
      }

      case "add-transit-stop": {
        const name = String(action.payload.name ?? action.payload.title ?? action.payload.city ?? "").trim();
        if (!name) return { action, success: false, error: "No transit stop name" };

        const coords = normalizeCoordinates(action.payload.coordinates ?? action.payload.coords);
        if (!coords || (coords[0] === 0 && coords[1] === 0)) {
          return { action, success: false, error: "No valid coordinates for transit stop" };
        }

        await appendCustomRouteStop(tripId, {
          name,
          coordinates: coords,
          description:
            String(action.payload.description ?? "").trim() ||
            "Транзитная точка / место подбора участников, не туристическая остановка Беларуси.",
          type: "custom",
        });
        return { action, success: true };
      }

      case "remove-stop": {
        const stopName = String(action.payload.name ?? "").trim();
        if (!stopName) return { action, success: false, error: "No stop name" };

        const currentPoints = useTripsStore.getState()
          .trips.find((t) => t.id === tripId)?.routePoints ?? [];

        const filtered = currentPoints.filter(
          (p) => p.name.toLowerCase() !== stopName.toLowerCase()
        );

        if (filtered.length === currentPoints.length) {
          return { action, success: false, error: `Stop "${stopName}" not found` };
        }

        try {
          await api.post(`/trips/${tripId}/route-points`, { points: filtered });
          useTripsStore.getState().setRoutePoints(tripId, filtered);
        } catch {
          return { action, success: false, error: "Failed to save route changes" };
        }
        return { action, success: true };
      }

      case "set-dates": {
        const startDate = action.payload.startDate as string | undefined;
        const endDate = action.payload.endDate as string | undefined;
        if (!startDate || !endDate) {
          return { action, success: false, error: "Need startDate + endDate" };
        }
        await api.patch(`/trips/${tripId}`, { startDate, endDate });
        return { action, success: true };
      }

      case "set-budget": {
        const amount = Number(action.payload.amount);
        if (!Number.isFinite(amount) || amount < 0) {
          return { action, success: false, error: "Invalid budget amount" };
        }
        const currency = String(action.payload.currency ?? "BYN");
        const clamped = Math.max(ALESYA_BUDGET_MIN_BYN, Math.min(ALESYA_BUDGET_MAX_BYN, Math.round(amount)));
        await api.patch(`/trips/${tripId}`, { totalBudget: clamped, currency });
        await api.patch(`/trips/${tripId}/creation`, {
          budgetMode: "use-budget",
          budgetAmount: clamped,
          budgetCurrency: currency,
        });
        return { action, success: true };
      }

      case "set-transport": {
        const transport = String(action.payload.transport ?? "").trim();
        if (!transport) return { action, success: false, error: "No transport type" };
        await api.patch(`/trips/${tripId}`, { preferredTransport: transport });
        await api.patch(`/trips/${tripId}/creation`, {
          transport: { preferredTransport: transport, segments: [] },
        });
        return { action, success: true };
      }

      case "set-departure": {
        const label = String(action.payload.label ?? action.payload.city ?? "").trim();
        if (!label) return { action, success: false, error: "No departure label" };
        const city = String(action.payload.city ?? label).trim();
        const country = String(action.payload.country ?? "").trim() || "Other";
        const coords = normalizeCoordinates(action.payload.coordinates ?? action.payload.coords);
        const lat = typeof action.payload.lat === "number" ? action.payload.lat : coords?.[0];
        const lng = typeof action.payload.lng === "number" ? action.payload.lng : coords?.[1];

        await api.patch(`/trips/${tripId}/creation`, {
          departureLocation: {
            label,
            city,
            country,
            source: "alesya",
            ...(typeof lat === "number" ? { lat } : {}),
            ...(typeof lng === "number" ? { lng } : {}),
          },
        });
        return { action, success: true };
      }

      case "rebuild-route": {
        // Optional sub-actions: departure + transport patches first.
        const departure = action.payload.departure as Record<string, unknown> | undefined;
        if (departure && (departure.label || departure.city)) {
          const subAction: AlesyaAction = {
            type: "set-departure",
            payload: departure,
          };
          const subResult = await executeAlesyaAction(subAction, trip);
          if (!subResult.success) {
            return { action, success: false, error: `departure patch failed: ${subResult.error}` };
          }
        }

        const transport = String(action.payload.transport ?? "").trim();
        if (transport) {
          await api.patch(`/trips/${tripId}`, { preferredTransport: transport });
          await api.patch(`/trips/${tripId}/creation`, {
            transport: { preferredTransport: transport, segments: [] },
          });
        }

        const brief = String(action.payload.brief ?? action.payload.query ?? trip.name ?? "").trim();
        if (!brief) return { action, success: false, error: "No brief for rebuild" };

        try {
          const res = await fetch("/api/ai/route", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              userMessage: brief,
              context: {
                tripId,
                departure: departure?.label,
                preferredTransport: transport || undefined,
                budgetPlanned: trip.creationState?.budgetAmount ?? trip.totalBudget,
                budgetAmount: trip.creationState?.budgetAmount ?? trip.totalBudget,
                budgetCurrency: trip.creationState?.budgetCurrency ?? trip.currency ?? "BYN",
                memberCount: Math.max(trip.members?.length ?? 0, trip.participantIds?.length ?? 0, 1),
                startDate: trip.startDate ?? trip.creationState?.travelDates?.departureDate,
                endDate: trip.endDate ?? trip.creationState?.travelDates?.returnDate,
                routePoints: [],
              },
            }),
          });
          if (!res.ok) return { action, success: false, error: "route generation failed" };
          const data = (await res.json()) as {
            route?: { points?: Array<{ name: string; coordinates: [number, number]; description?: string }> };
          };
          const points = data.route?.points ?? [];
          if (!points.length) {
            return { action, success: false, error: "no places returned by route builder" };
          }
          const stops: RouteStopPayload[] = points.map((p) => ({
            name: p.name,
            coordinates: p.coordinates,
            description: p.description,
          }));
          await applyAlesyaRouteToTrip(tripId, stops);
          return { action, success: true };
        } catch (err) {
          return { action, success: false, error: String(err) };
        }
      }

      default:
        return { action, success: false, error: `Unknown action type: ${action.type}` };
    }
  } catch (err) {
    return { action, success: false, error: String(err) };
  }
}
