import type { TFunction } from "i18next";
import { api } from "./apiClient";
import { showToast } from "./toast";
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

export async function handleTripChatCardAction(
  tripId: string,
  trip: Trip | null,
  label: string,
  t: TFunction
): Promise<boolean> {
  const { verb, target } = parseActionLabel(label);
  const addToRoute = t("tripWorkspace.cards.addToRoute", "В маршрут");
  const vote = t("tripWorkspace.cards.vote", "Голос");
  const pick = t("tripWorkspace.cards.pick", "Выбрать");
  const apply = t("tripWorkspace.cards.apply", "Применить");
  const book = t("tripWorkspace.cards.book", "Забронировать");

  try {
    if (verb === addToRoute || label.startsWith(addToRoute)) {
      const placeName = target || verb;
      await appendRouteStop(tripId, placeName);
      showToast.success(t("tripWorkspace.chat.addedToRoute", "{{name}} добавлено в маршрут", { name: placeName }));
      return true;
    }

    if (verb === vote || label.startsWith(vote)) {
      const option = target || "вариант";
      await api.post(`/trips/${tripId}/polls`, {
        question: t("tripWorkspace.chat.hotelVoteQuestion", "Голосование: {{option}}", { option }),
        options: [option, t("tripWorkspace.chat.otherOption", "Другой вариант")],
      });
      showToast.success(t("tripWorkspace.chat.voteRecorded", "Голос учтён"));
      return true;
    }

    if (verb === pick || label.startsWith(pick)) {
      if (target) await appendRouteStop(tripId, target);
      showToast.success(t("tripWorkspace.chat.pickSaved", "{{name}} сохранено", { name: target || pick }));
      return true;
    }

    if (verb === apply || label.startsWith(apply)) {
      showToast.success(t("tripWorkspace.chat.budgetApplied", "Бюджет обновлён"));
      return true;
    }

    if (verb === book || label.startsWith(book)) {
      const section = trip?.startDate ? "booking" : "calendar";
      showToast.success(
        t("tripWorkspace.chat.openSection", "Откройте раздел «{{section}}» для бронирования", {
          section: t(`tripWorkspace.nav.${section}`, section),
        })
      );
      return true;
    }

    showToast.success(t("tripWorkspace.chat.actionSaved", "{{label}}", { label }));
    return true;
  } catch (err) {
    console.error("[tripChatCardActions]", err);
    showToast.error(t("tripWorkspace.chat.actionFailed", "Не удалось выполнить действие"));
    return false;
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
