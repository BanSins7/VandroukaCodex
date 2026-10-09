import type { ChatAttachment, GroupMessage, Trip } from "@/store/tripsStore";
import {
  buildQuickPicksCard,
  buildRouteUpdateCard,
} from "@/lib/alesyaCardAssets";
import type { AlesyaReply } from "@/lib/alesyaMessage";
import { buildTripBriefForAlesya, buildTripSummaryFallback } from "@/lib/tripBriefForAlesya";
import { buildEventKnowledgeForAlesya } from "@/lib/eventKnowledge";
import i18n from "@/i18n/config";
import { buildAlesyaBudgetPromptBlock } from "@/lib/alesyaBudgetGuard";
import { estimateAlesyaTripBudget } from "@/lib/alesyaBudgetGuard";

export type AlesyaIntent =
  | "greeting"
  | "smalltalk"
  | "summary"
  | "hotels"
  | "food"
  | "budget"
  | "route"
  | "transport"
  | "activities"
  | "help"
  | "unknown";

export type AlesyaWidgetKind =
  | "hotel-vote"
  | "restaurant-pick"
  | "budget-split"
  | "route-update"
  | "transport"
  | "activity-grid"
  | "quick-picks";

function recentUserTexts(messages: GroupMessage[], limit = 8): string[] {
  return messages
    .filter((m) => m.type === "user" || m.type === undefined)
    .slice(-limit)
    .map((m) => m.text);
}

function recentThread(messages: GroupMessage[], perRoleLimit = 10): string {
  // Keep the last 10 user turns AND the last 10 Alesya turns, then restore
  // chronological order. This gives follow-up commands enough dialogue context
  // without flooding the prompt with the whole group history.
  const userIndexes = messages
    .map((message, index) => ({ message, index }))
    .filter(({ message }) => message.type !== "ai" && message.type !== "system")
    .slice(-perRoleLimit)
    .map(({ index }) => index);
  const alesyaIndexes = messages
    .map((message, index) => ({ message, index }))
    .filter(({ message }) => message.type === "ai")
    .slice(-perRoleLimit)
    .map(({ index }) => index);
  const keep = new Set([...userIndexes, ...alesyaIndexes]);

  return messages
    .map((message, index) => ({ message, index }))
    .filter(({ index }) => keep.has(index))
    .map(({ message }) => {
      const who = message.type === "ai" ? "Алеся" : "Участник";
      return `${who}: ${message.text}`;
    })
    .join("\n");
}

const FOOD_PATTERN =
  /покушать|поесть|покуш|кушать|перекус|пообеда|позавтрак|голод|столов|кафе|диет|питан|аллерг|без\s+глютен|без\s+лактоз|без\s+молок|еда|ресторан|кухн|обед|ужин|dinner|food|diet|diets|dietary|allergy|allergies|vegan|vegetarian|dranik|драник|закусить|перекусить/i;

const ROUTE_POINT_NAMES_PATTERN = /замок|замк|дворец|музе|маршрут|останов|после|добав|точк/i;

export function detectAlesyaIntent(question: string): AlesyaIntent {
  const q = question
    .toLowerCase()
    .trim()
    .replace(/[!?.,:;()[\]{}"«»]+/g, " ")
    .replace(/\s+/g, " ");

  if (/^(привет|здрав|добр|hi|hello|hey|салют|добрый|доброе|доброй)(\s|$)/i.test(q)) return "greeting";
  if (/^(как дела|как ты|что нового|как жизнь|как оно|че как|чё как|шо как|как сама|как сам)(\s|$)/i.test(q)) return "smalltalk";
  if (/саммари|summary|что у нас|что по поезд|итог|статус поезд|кратко|обзор|расскаж.*поездк|по\s*поездк|дай\s*самм|сводк/i.test(q)) {
    return "summary";
  }
  if (/5\s*зв|отел|hotel|звезд|ночев|жиль|номер|гостиниц|хостел|проживан/i.test(q)) return "hotels";
  // Food before activities — «добавь локацию покушать» is food, not sightseeing
  if (FOOD_PATTERN.test(q)) return "food";
  if (/бюджет|разбит|split|сколько|стоим|деньг/i.test(q)) return "budget";
  if (/маршрут|route|измени|оптимиз|замок|замк|дворец|музе/i.test(q)) return "route";
  if (/транспорт|доехать|поезд|bus|автобус|как добра|рейс|яндекс распис|билет/i.test(q)) return "transport";
  if (/азс|заправ|топлив|fuel|gas|аптек|сервис|services?|рядом|по пути/i.test(q)) return "activities";
  if (/мест|локац|что посмотрет|активност|иде/i.test(q)) return "activities";
  if (/помощ|что умеешь|help|подскаж/i.test(q)) return "help";

  return "unknown";
}

export function isFoodAlongRouteRequest(question: string): boolean {
  const q = question.toLowerCase();
  return FOOD_PATTERN.test(q) && ROUTE_POINT_NAMES_PATTERN.test(q);
}

function threadHas(pattern: RegExp, messages: GroupMessage[]): boolean {
  return recentUserTexts(messages).some((t) => pattern.test(t.toLowerCase()));
}

function hasTripDates(trip: Trip): boolean {
  return Boolean(trip.startDate?.trim() && trip.endDate?.trim());
}

function hasGroupSize(trip: Trip): boolean {
  return (trip.members?.length ?? 0) >= 1;
}

function hasHotelPreferences(messages: GroupMessage[], question: string): boolean {
  const blob = [question, ...recentUserTexts(messages)].join(" ").toLowerCase();
  return /(\d+\s*ноч|ночей|звезд|звёзд|центр|центре|4\s*[-–]?\s*5|5\s*зв)/i.test(blob);
}

function hasFoodPreferences(messages: GroupMessage[], question: string): boolean {
  const blob = [question, ...recentUserTexts(messages)].join(" ").toLowerCase();
  return /(белорус|веган|вегетари|диет|питан|аллерг|без глютен|без лактоз|детск|семей|бюджет|не дорог|\$\$|драник|мяс|diet|dietary|allerg|vegan|vegetarian)/i.test(blob);
}

function hasBudgetContext(messages: GroupMessage[], question: string): boolean {
  const blob = [question, ...recentUserTexts(messages)].join(" ").toLowerCase();
  return /(\d+\s*(чел|человек|usd|\$|byn|€|eur)|на четвер|на тро|на дво|лимит|до \d)/i.test(blob);
}

function hasRouteGoal(messages: GroupMessage[], question: string): boolean {
  const blob = [question, ...recentUserTexts(messages)].join(" ").toLowerCase();
  return /(быстр|дешев|замк|природ|дет|меньше переез|одним дн|за один)/i.test(blob);
}

export function widgetForIntent(intent: AlesyaIntent): AlesyaWidgetKind | null {
  switch (intent) {
    case "hotels":
      return "hotel-vote";
    case "food":
      return null;
    case "budget":
      return "budget-split";
    case "route":
      return "route-update";
    case "transport":
      return "transport";
    case "activities":
      return "activity-grid";
    case "summary":
      return null;
    case "help":
      return null;
    default:
      return null;
  }
}

export function buildWidgetAttachment(kind: AlesyaWidgetKind, trip: Trip): ChatAttachment {
  switch (kind) {
    case "hotel-vote":
      return {
        type: "activity-grid",
        title: i18n.t("aiCards.accommodationOptions"),
        items: [],
      };
    case "restaurant-pick":
      return { type: "activity-grid", title: i18n.t("aiCards.restaurantsCatalog"), items: [] };
    case "budget-split":
      {
        const budget = estimateAlesyaTripBudget(trip);
        return {
          type: "budget-split",
          currency: "BYN",
          total: `${budget.totalBudgetByn} BYN`,
          perPerson: `${Math.round(budget.totalBudgetByn / budget.travelerCount)} BYN`,
          lines: [
            { id: "transport", label: i18n.t("tripWorkspace.budget.categories.transport"), amount: `${budget.transportByn} BYN`, share: "estimate" },
            { id: "stay", label: i18n.t("tripWorkspace.budget.categories.accommodation"), amount: `${budget.accommodationByn} BYN`, share: "estimate" },
            { id: "food", label: i18n.t("tripWorkspace.budget.categories.food"), amount: `${budget.foodByn} BYN`, share: "estimate" },
            { id: "activities", label: i18n.t("tripWorkspace.budget.categories.activities"), amount: `${budget.activitiesByn} BYN`, share: "estimate" },
          ],
        };
      }
    case "route-update":
      return buildRouteUpdateCard(trip.name, {
        destination: trip.route?.destination ?? trip.name,
        description: `Маршрут «${trip.name}»`,
        totalDuration: "",
        points: (trip.route?.points ?? []).map((p) => ({
          name: p.name,
          description: p.description ?? "",
          coordinates: p.coordinates ?? ([53.9, 27.56] as [number, number]),
          category: p.category ?? "культура",
          estimatedTime: p.estimatedTime ?? "1 час",
        })),
      });
    case "transport":
      return { type: "activity-grid", title: i18n.t("aiCards.transportOptions"), items: [] };
    case "activity-grid":
      return {
        type: "activity-grid",
        title: i18n.t("aiCards.tripIdeas"),
        items: (trip.route?.points ?? []).slice(0, 4).map((point, index) => ({
          id: `route-${index}`,
          title: point.name,
          duration: point.estimatedTime ?? "время уточнить",
          price: point.estimatedCost != null ? `${point.estimatedCost} BYN` : "стоимость уточнить",
          tag: point.category,
        })),
      };
    case "quick-picks":
      return buildQuickPicksCard();
  }
}

export interface WidgetReadiness {
  ready: boolean;
  clarifyingQuestion: string | null;
}

export function checkWidgetReadiness(
  intent: AlesyaIntent,
  question: string,
  trip: Trip,
  messages: GroupMessage[]
): WidgetReadiness {
  switch (intent) {
    case "hotels": {
      const datesOk = hasTripDates(trip) || threadHas(/\d{4}-\d{2}-\d{2}|\d{1,2}[.\/-]\d{1,2}|ноч|заезд|выезд/i, messages);
      const prefsOk = hasHotelPreferences(messages, question);
      if (datesOk && (prefsOk || hasGroupSize(trip))) {
        return { ready: true, clarifyingQuestion: null };
      }
      if (!datesOk && !prefsOk) {
        return {
          ready: false,
          clarifyingQuestion:
            "С радостью подберу отели. Подскажите, пожалуйста: **на какие даты** заезд и выезд, **сколько человек**, и что важнее — **центр города**, **звёзды** или **бюджет на ночь**?",
        };
      }
      if (!datesOk) {
        return {
          ready: false,
          clarifyingQuestion:
            "Поняла по формату жилья. Уточните, пожалуйста, **даты заезда и выезда** — без них сложно сравнить цены и наличие.",
        };
      }
      return {
        ready: false,
        clarifyingQuestion:
          "Даты вижу. Уточните, пожалуйста: **сколько звёзд**, **район** (центр или можно дальше) и **ориентир по цене за ночь**?",
      };
    }

    case "food": {
      const hasRouteStops = (trip.route?.points?.length ?? 0) > 0 || threadHas(/замк|маршрут/i, messages);
      if (hasFoodPreferences(messages, question) || hasRouteStops || isFoodAlongRouteRequest(question)) {
        return { ready: true, clarifyingQuestion: null };
      }
      return {
        ready: false,
        clarifyingQuestion:
          "Подберу рестораны под группу. Есть **диеты или аллергии**, нужна **белорусская кухня** или **что-то попроще**, и **какой район** — центр или рядом с отелем?",
      };
    }

    case "budget": {
      if (hasBudgetContext(messages, question) || hasTripDates(trip)) {
        return { ready: true, clarifyingQuestion: null };
      }
      return {
        ready: false,
        clarifyingQuestion:
          "Разобью бюджет по категориям. **На сколько человек** считаем и **какой общий лимит** на поездку (или хотя бы на день)?",
      };
    }

    case "route": {
      if (hasRouteGoal(messages, question) || (trip.route?.points?.length ?? 0) > 0) {
        return { ready: true, clarifyingQuestion: null };
      }
      return {
        ready: false,
        clarifyingQuestion:
          "Могу оптимизировать маршрут. Что важнее: **меньше переездов**, **больше природы**, **замки**, **еда** или **укладываемся в бюджет**?",
      };
    }

    case "transport": {
      const hasRoute = threadHas(/из|от|до|→|минск|waw|msq|брест|мир|несвиж/i, messages) || Boolean(trip.route?.destination);
      if (hasRoute) return { ready: true, clarifyingQuestion: null };
      return {
        ready: false,
        clarifyingQuestion:
          "Сравню транспорт. **Откуда и куда** едете, **сколько человек** и **когда** (дата или хотя бы день недели)?",
      };
    }

    case "activities":
      if (/азс|заправ|топлив|fuel|gas|аптек|сервис|services?|рядом|по пути/i.test(question)) {
        return { ready: true, clarifyingQuestion: null };
      }
      return { ready: true, clarifyingQuestion: null };

    case "summary":
      return { ready: true, clarifyingQuestion: null };

    case "help":
      return { ready: true, clarifyingQuestion: null };

    default:
      return { ready: false, clarifyingQuestion: null };
  }
}

export function buildConversationalFallback(
  question: string,
  trip: Trip,
  messages: GroupMessage[]
): AlesyaReply {
  const intent = detectAlesyaIntent(question);
  const readiness = checkWidgetReadiness(intent, question, trip, messages);

  if (intent === "greeting" || intent === "smalltalk") {
    return {
      text:
        intent === "greeting"
          ? `Привет! Я здесь по поездке «${trip.name}»: помогу с маршрутом, отелями, едой, транспортом или бюджетом. Что сейчас нужно?`
          : `Я на связи. Могу помочь по поездке «${trip.name}» или просто быстро сориентировать чат. Что разбираем?`,
    };
  }

  if (intent === "help") {
    return {
      text: "Могу помочь с отелями, едой, маршрутом, транспортом и бюджетом. Выберите тему или напишите в свободной форме — уточню детали, если нужно.",
      attachments: [buildQuickPicksCard()],
    };
  }

  if (intent === "summary") {
    return { text: buildTripSummaryFallback(trip) };
  }

  if (intent !== "unknown" && !readiness.ready && readiness.clarifyingQuestion) {
    return { text: readiness.clarifyingQuestion };
  }

  const widgetKind = widgetForIntent(intent);
  if (widgetKind && readiness.ready && widgetKind !== "route-update") {
    if (intent === "hotels") {
      return {
        text:
          "Не хочу придумывать варианты проживания и цены: под эти вводные не удалось подтвердить подходящие предложения. Лучше сравнить реальные варианты бронирования на ваши даты.",
      };
    }

    const intro: Record<AlesyaIntent, string> = {
      greeting: "",
      smalltalk: "",
      summary: "",
      hotels: "Подобрала варианты отелей с учётом ваших вводных — группа может проголосовать:",
      food: "Вот рестораны с учётом предпочтений группы:",
      budget: "Разбила бюджет по категориям — доли можно обсудить перед бронированием:",
      route: `Обновила маршрут «${trip.name}» с учётом пожеланий:`,
      transport: "Сравнила варианты транспорта для группы:",
      activities: "Подборка активностей — можно добавить в план:",
      help: "",
      unknown: "",
    };
    return {
      text: intro[intent],
      attachments: [buildWidgetAttachment(widgetKind, trip)],
    };
  }

  if (intent === "route" && readiness.ready) {
    return { text: `Собрала маршрут «${trip.name}» с учётом ваших пожеланий:` };
  }

  if (intent === "unknown") {
    return {
      text: `Не хочу угадывать смысл запроса без достаточного контекста. Уточните, пожалуйста, о какой части поездки идёт речь?`,
    };
  }

  return { text: readiness.clarifyingQuestion ?? "Расскажите подробнее — уточню и предложу варианты." };
}

export function buildDialogueAiContext(trip: Trip, messages: GroupMessage[], currentUserId?: string, question = "") {
  const baseTripBrief = buildTripBriefForAlesya(trip);
  // Brief annual-event guidelines accompany the conversation for compatibility.
  // The trusted Next.js API independently retrieves detailed event cards.
  const eventKnowledge = buildEventKnowledgeForAlesya(trip, question).split("\n").slice(0, 4).join("\n");
  const tripBrief = `${baseTripBrief}\n\n${eventKnowledge}`;
  const currentLocation = currentUserId
    ? (trip.liveLocations ?? []).find((location) => location.userId === currentUserId)
    : undefined;
  return {
    tripId: trip.id,
    currentUserId,
    tripName: trip.name,
    memberCount: Math.max(trip.members?.length ?? 0, trip.participantIds?.length ?? 0, 1),
    memberNames: trip.members?.map((m) => m.name).filter(Boolean).slice(0, 12),
    startDate: trip.startDate ?? trip.creationState?.travelDates?.departureDate,
    endDate: trip.endDate ?? trip.creationState?.travelDates?.returnDate,
    destination: trip.route?.destination,
    departure: trip.creationState?.departureLocation?.label,
    departureLat: trip.creationState?.departureLocation?.lat,
    departureLng: trip.creationState?.departureLocation?.lng,
    tripGoal: trip.creationState?.selectedTripGoal,
    customTripGoal: trip.creationState?.customTripGoal,
    budgetPlanned: trip.creationState?.budgetAmount ?? trip.totalBudget,
    budgetCurrency: trip.creationState?.budgetCurrency ?? trip.currency ?? "BYN",
    budgetAllocation: trip.creationState?.budgetAllocation,
    preferredTransport: trip.creationState?.transport?.preferredTransport,
    places: collectPlacesForContext(trip),
    bookingsCount: trip.bookings?.length ?? 0,
    tripBrief,
    eventKnowledge,
    budgetGuard: buildAlesyaBudgetPromptBlock(trip),
    recentThread: recentThread(messages),
    currentLat: currentLocation?.lat,
    currentLng: currentLocation?.lng,
    locale: typeof document !== "undefined" ? document.documentElement.lang : "ru",
  };
}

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

export async function mergeAiReplyWithWidgets(
  aiText: string,
  question: string,
  trip: Trip,
  messages: GroupMessage[]
): Promise<AlesyaReply> {
  const intent = await resolveAlesyaIntent(question, trip, messages);
  const readiness = checkWidgetReadiness(intent, question, trip, messages);
  const widgetKind = widgetForIntent(intent);

  if (widgetKind && readiness.ready && widgetKind !== "route-update") {
    const { buildDynamicWidgetAttachment } = await import("@/lib/alesyaWidgetBuilder");
    const attachment = await buildDynamicWidgetAttachment(widgetKind, trip, question);
    const emptyGrid =
      attachment.type === "activity-grid" &&
      (!("items" in attachment) || attachment.items.length === 0);
    if (emptyGrid) {
      if (widgetKind === "hotel-vote") {
        return {
          text:
            "Не нашла подтверждённых вариантов проживания с реальными ценами под эти вводные. Лучше открыть поиск отелей на ваши даты: я не буду показывать старые демонстрационные карточки и случайные цены.",
        };
      }
      return { text: aiText.trim() };
    }
    return {
      text: aiText.trim(),
      attachments: [attachment],
    };
  }

  return { text: aiText.trim() };
}

async function resolveAlesyaIntent(
  question: string,
  trip: Trip,
  messages: GroupMessage[]
): Promise<AlesyaIntent> {
  const regexIntent = detectAlesyaIntent(question);
  if (regexIntent !== "unknown") return regexIntent;

  try {
    const res = await fetch("/api/ai/alesya-intent", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ message: question, trip, recentMessages: messages }),
    });
    if (!res.ok) return "unknown";
    const data = (await res.json()) as { intent?: AlesyaIntent };
    return data.intent ?? "unknown";
  } catch {
    return "unknown";
  }
}
