import type { Trip } from "@/store/tripsStore";
import { useTripsStore } from "@/store/tripsStore";
import { applyAlesyaRouteToTrip, type RouteStopPayload } from "./alesyaRouteReply";
import { api } from "./apiClient";

export type AlesyaActionType =
  | "add-stop"
  | "remove-stop"
  | "set-dates"
  | "set-budget"
  | "set-transport";

export interface AlesyaAction {
  type: AlesyaActionType;
  payload: Record<string, unknown>;
}

export interface AlesyaActionResult {
  action: AlesyaAction;
  success: boolean;
  error?: string;
}

/**
 * Extracts hidden action blocks from AI reply.
 * Format: <!-- ACTION: {"type":"add-stop","payload":{"name":"Мирский замок",...}} -->
 */
export function extractAlesyaActions(replyText: string): AlesyaAction[] {
  const results: AlesyaAction[] = [];
  const regex = /<!--\s*ACTION:\s*(\{[\s\S]*?\})\s*-->/g;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(replyText)) !== null) {
    try {
      const parsed = JSON.parse(match[1]);
      if (parsed.type && parsed.payload) {
        results.push(parsed as AlesyaAction);
      }
    } catch {
      // skip malformed action
    }
  }
  return results;
}

/**
 * Strips ACTION blocks from reply so user doesn't see them.
 */
export function stripActionsFromReply(replyText: string): string {
  return replyText.replace(/<!--\s*ACTION:\s*\{[\s\S]*?\}\s*-->/g, "").trim();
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

export async function executeAlesyaAction(
  action: AlesyaAction,
  trip: Trip
): Promise<AlesyaActionResult> {
  const tripId = trip.id;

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
          coordinates: coords,
          description: String(action.payload.description ?? "").trim() || undefined,
        };

        await applyAlesyaRouteToTrip(tripId, [stop]);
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
        if (!Number.isFinite(amount) || amount <= 0) {
          return { action, success: false, error: "Invalid budget amount" };
        }
        const currency = String(action.payload.currency ?? "BYN");
        await api.patch(`/trips/${tripId}`, { totalBudget: amount, currency });
        return { action, success: true };
      }

      case "set-transport": {
        const transport = String(action.payload.transport ?? "").trim();
        if (!transport) return { action, success: false, error: "No transport type" };
        await api.patch(`/trips/${tripId}`, { preferredTransport: transport });
        return { action, success: true };
      }

      default:
        return { action, success: false, error: `Unknown action type: ${action.type}` };
    }
  } catch (err) {
    return { action, success: false, error: String(err) };
  }
}