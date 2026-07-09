import type { TFunction } from "i18next";
import { api } from "./apiClient";
import { showToast } from "./toast";
import { parseRouteStopsPayload, applyAlesyaRouteToTrip, type RouteStopPayload } from "./alesyaRouteReply";
import { saveTripBudget } from "@/hooks/useTripWorkspaceSections";
import { useTripsStore } from "@/store/tripsStore";
import type { Trip } from "@/store/tripsStore";

function parseActionLabel(label: string): { verb: string; target: string } {
  const idx = label.indexOf(":");
  if (idx === -1) return { verb: label.trim(), target: "" };
  return { verb: label.slice(0, idx).trim(), target: label.slice(idx + 1).trim() };
}

async function resolveCatalogStop(name: string): Promise<RouteStopPayload> {
  const res = await api.get<{
    items?: Array<{ id: string; name: string; coordinates?: [number, number]; description?: string }>;
  }>(`/locations/catalog?q=${encodeURIComponent(name)}&limit=8`, { skipAuth: true });
  const item = (res.items ?? []).find((candidate) => {
    const coords = candidate.coordinates;
    return Array.isArray(coords) && coords.length === 2 && coords.every(Number.isFinite);
  });
  if (!item?.coordinates) {
    throw new Error(`No catalog coordinates for ${name}`);
  }
  return {
    name: item.name,
    coordinates: item.coordinates,
    description: item.description,
  };
}

async function appendRouteStop(tripId: string, name: string, description = "") {
  const resolved = await resolveCatalogStop(name);
  const route = await api.get<{
    stops: Array<{
      id: string;
      day: number;
      time: string;
      name: string;
      description?: string;
      coordinates: [number, number];
      image?: string;
      tags?: unknown[];
      show_start?: boolean;
      showStart?: boolean;
      position?: number;
    }>;
    legs: unknown[];
  }>(`/trips/${tripId}/route`);

  const day = route.stops.length > 0 ? Math.max(...route.stops.map((s) => s.day)) : 1;
  const newStop = {
    day,
    time: "12:00",
    name: resolved.name,
    description: description || resolved.description || "",
    coordinates: resolved.coordinates,
    show_start: false,
  };

  await api.put(`/trips/${tripId}/route`, {
    stops: [...route.stops, newStop],
    legs: route.legs ?? [],
  });
}

async function replaceRouteStops(
  tripId: string,
  stops: Array<{ name: string; coordinates: [number, number]; description?: string }>
) {
  await applyAlesyaRouteToTrip(tripId, stops);
}

export interface CardActionResult {
  ok: boolean;
  alesyaText?: string;
}

export interface TripChatCardActionOptions {
  mockMode?: boolean;
}

export async function handleTripChatCardAction(
  tripId: string,
  trip: Trip | null,
  label: string,
  t: TFunction,
  options?: TripChatCardActionOptions
): Promise<CardActionResult> {
  const { verb, target } = parseActionLabel(label);
  const addToRoute = t("tripWorkspace.cards.addToRoute");
  const vote = t("tripWorkspace.cards.vote");
  const pick = t("tripWorkspace.cards.pick");
  const applyRoute = t("tripWorkspace.cards.applyRoute");
  const applyBudget = t("tripWorkspace.cards.applyBudget");
  const apply = t("tripWorkspace.cards.apply");
  const book = t("tripWorkspace.cards.book");
  const mockMode = options?.mockMode ?? false;

  const alesyaAdded = (name: string) =>
    t("tripWorkspace.chat.alesyaAddedToRoute", { name });

  try {
    if (verb === addToRoute || label.startsWith(addToRoute)) {
      const placeName = target || verb;
      if (!mockMode) {
        await appendRouteStop(tripId, placeName);
      }
      return { ok: true, alesyaText: alesyaAdded(placeName) };
    }

    if (verb === vote || label.startsWith(vote)) {
      const option = target || t("tripWorkspace.chat.hotelOptionFallback");
      if (!mockMode && target) {
        await appendRouteStop(
          tripId,
          target,
          t("tripWorkspace.chat.hotelStopNote")
        );
      }
      return { ok: true, alesyaText: alesyaAdded(option) };
    }

    if (verb === pick || label.startsWith(pick)) {
      const name = target || pick;
      if (!mockMode && target) {
        await appendRouteStop(tripId, target);
      }
      return { ok: true, alesyaText: alesyaAdded(name) };
    }

    if (verb === applyRoute || label.startsWith(applyRoute)) {
      const stops = parseRouteStopsPayload(target);
      if (stops.length === 0) {
        showToast.error(t("tripWorkspace.chat.actionFailed"));
        return { ok: false };
      }
      if (!mockMode && stops.length > 0) {
        await replaceRouteStops(tripId, stops);
        showToast.success(t("tripWorkspace.chat.routeApplied"));
      }
      return {
        ok: true,
        alesyaText: t(
          "tripWorkspace.chat.alesyaRouteApplied", { count: stops.length || 0 }
        ),
      };
    }

    if (verb === applyBudget || label.startsWith(applyBudget)) {
      const rawTotal = target.replace(/[^\d.,]/g, "").replace(",", ".");
      const parsed = parseFloat(rawTotal);
      if (!mockMode && Number.isFinite(parsed) && parsed > 0) {
        await saveTripBudget(tripId, { total_budget: parsed });
        useTripsStore.getState().updateTrip(tripId, { totalBudget: parsed });
        showToast.success(t("tripWorkspace.chat.budgetApplied"));
      }
      return {
        ok: true,
        alesyaText: t(
          "tripWorkspace.chat.alesyaBudgetApplied"
        ),
      };
    }

    if (verb === apply || label.startsWith(apply)) {
      return {
        ok: true,
        alesyaText: t(
          "tripWorkspace.chat.alesyaBudgetApplied"
        ),
      };
    }

    if (verb === book || label.startsWith(book)) {
      const section = trip?.startDate ? "booking" : "calendar";
      return {
        ok: true,
        alesyaText: t(
          "tripWorkspace.chat.alesyaOpenSection", { section: t(`tripWorkspace.nav.${section}`, section) }
        ),
      };
    }

    return {
      ok: true,
      alesyaText: t("tripWorkspace.chat.alesyaActionAck", { label }),
    };
  } catch (err) {
    console.error("[tripChatCardActions]", err);
    showToast.error(t("tripWorkspace.chat.actionFailed"));
    return { ok: false };
  }
}

export function countUnreadMessages(
  messages: Trip["groupMessages"],
  lastReadMessageId: string | undefined,
  currentUserId: string | undefined
): number {
  if (!messages.length) return 0;
  let startIdx = 0;
  if (lastReadMessageId) {
    const idx = messages.findIndex((m) => m.id === lastReadMessageId);
    startIdx = idx >= 0 ? idx + 1 : 0;
  }
  return messages.slice(startIdx).filter(
    (m) => m.userId !== currentUserId && m.type !== "system" && !m.deleted
  ).length;
}
