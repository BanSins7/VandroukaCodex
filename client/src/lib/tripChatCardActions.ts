import type { TFunction } from "i18next";
import { api } from "./apiClient";
import { showToast } from "./toast";
import { parseRouteStopsPayload, applyAlesyaRouteToTrip } from "./alesyaRouteReply";
import { saveTripBudget } from "@/hooks/useTripWorkspaceSections";
import { useTripsStore } from "@/store/tripsStore";
import type { Trip } from "@/store/tripsStore";

function parseActionLabel(label: string): { verb: string; target: string } {
  const idx = label.indexOf(":");
  if (idx === -1) return { verb: label.trim(), target: "" };
  return { verb: label.slice(0, idx).trim(), target: label.slice(idx + 1).trim() };
}

async function appendRouteStop(tripId: string, name: string, description = "") {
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
    name,
    description,
    coordinates: [53.9, 27.56] as [number, number],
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
  const addToRoute = t("tripWorkspace.cards.addToRoute", "В маршрут");
  const vote = t("tripWorkspace.cards.vote", "Голос");
  const pick = t("tripWorkspace.cards.pick", "Выбрать");
  const applyRoute = t("tripWorkspace.cards.applyRoute", "Применить маршрут");
  const applyBudget = t("tripWorkspace.cards.applyBudget", "Применить бюджет");
  const apply = t("tripWorkspace.cards.apply", "Применить");
  const book = t("tripWorkspace.cards.book", "Забронировать");
  const mockMode = options?.mockMode ?? false;

  const alesyaAdded = (name: string) =>
    t("tripWorkspace.chat.alesyaAddedToRoute", "Ок, **{{name}}** добавила в маршрут.", { name });

  try {
    if (verb === addToRoute || label.startsWith(addToRoute)) {
      const placeName = target || verb;
      if (!mockMode) {
        await appendRouteStop(tripId, placeName);
      }
      return { ok: true, alesyaText: alesyaAdded(placeName) };
    }

    if (verb === vote || label.startsWith(vote)) {
      const option = target || t("tripWorkspace.chat.hotelOptionFallback", "отель");
      if (!mockMode && target) {
        await appendRouteStop(
          tripId,
          target,
          t("tripWorkspace.chat.hotelStopNote", "Проживание — выбор группы")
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
      if (!mockMode && stops.length > 0) {
        await replaceRouteStops(tripId, stops);
        showToast.success(t("tripWorkspace.chat.routeApplied", "Маршрут обновлён"));
      }
      return {
        ok: true,
        alesyaText: t(
          "tripWorkspace.chat.alesyaRouteApplied",
          "Готово — **{{count}}** остановок в маршруте. Загляните в раздел «Маршрут».",
          { count: stops.length || 0 }
        ),
      };
    }

    if (verb === applyBudget || label.startsWith(applyBudget)) {
      const rawTotal = target.replace(/[^\d.,]/g, "").replace(",", ".");
      const parsed = parseFloat(rawTotal);
      if (!mockMode && Number.isFinite(parsed) && parsed > 0) {
        await saveTripBudget(tripId, { total_budget: parsed });
        useTripsStore.getState().updateTrip(tripId, { totalBudget: parsed });
        showToast.success(t("tripWorkspace.chat.budgetApplied", "Бюджет обновлён"));
      }
      return {
        ok: true,
        alesyaText: t(
          "tripWorkspace.chat.alesyaBudgetApplied",
          "Готово, обновила разбивку бюджета под ваш выбор."
        ),
      };
    }

    if (verb === apply || label.startsWith(apply)) {
      return {
        ok: true,
        alesyaText: t(
          "tripWorkspace.chat.alesyaBudgetApplied",
          "Готово, обновила разбивку бюджета под ваш выбор."
        ),
      };
    }

    if (verb === book || label.startsWith(book)) {
      const section = trip?.startDate ? "booking" : "calendar";
      return {
        ok: true,
        alesyaText: t(
          "tripWorkspace.chat.alesyaOpenSection",
          "Принято. Загляните в раздел «{{section}}», там можно оформить бронь.",
          { section: t(`tripWorkspace.nav.${section}`, section) }
        ),
      };
    }

    return {
      ok: true,
      alesyaText: t("tripWorkspace.chat.alesyaActionAck", "Ок, учла: {{label}}", { label }),
    };
  } catch (err) {
    console.error("[tripChatCardActions]", err);
    showToast.error(t("tripWorkspace.chat.actionFailed", "Не удалось выполнить действие"));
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
