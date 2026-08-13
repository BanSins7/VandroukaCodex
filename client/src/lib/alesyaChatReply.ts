import type { GroupMessage, Trip } from "@/store/tripsStore";
import { useTripsStore } from "@/store/tripsStore";
import { api } from "@/lib/apiClient";
import { ALESYA_ID, ALESYA_MENTION, stripAlesyaMention } from "@/lib/alesyaMentions";
import {
  createAlesyaMessage,
  type AlesyaReply,
} from "@/lib/alesyaMessage";
import {
  buildConversationalFallback,
  buildDialogueAiContext,
  checkWidgetReadiness,
  detectAlesyaIntent,
  mergeAiReplyWithWidgets,
} from "@/lib/alesyaDialogue";
import { attachRouteWidgetIfReady } from "@/lib/alesyaRouteReply";
import { classifyAlesyaScopeRemote, type AlesyaSurface } from "@/lib/alesyaCore";
import {
  extractAlesyaActions,
  stripActionsFromReply,
  executeAlesyaAction,
  type AlesyaAction,
} from "@/lib/alesyaActions";
import { showToast } from "@/lib/toast";
import { isBulkRouteMutation } from "@/lib/alesyaPolicy";

export function messageMentionsAlesya(text: string): boolean {
  return ALESYA_MENTION.test(text);
}

function mapApiMessageToGroup(m: Record<string, unknown>): GroupMessage {
  return {
    id: String(m.id),
    userId: String(m.user_id ?? ALESYA_ID),
    userName: String(m.user_name ?? "Алеся"),
    text: String(m.text ?? ""),
    timestamp: String(m.created_at ?? new Date().toISOString()),
    type: (m.type as GroupMessage["type"]) ?? "ai",
    reactions: (m.reactions as GroupMessage["reactions"]) ?? [],
    attachments: (m.attachments as GroupMessage["attachments"]) ?? undefined,
  };
}

interface FetchAiResult {
  text: string;
  webUsed: boolean;
  sources: Array<{ title: string; url?: string }>;
  scopeBlocked?: boolean;
  actions?: AlesyaAction[];
}

function replaceLocalProviderPlaceholder(question: string, reply: string): string {
  if (reply.trim() !== "QA deterministic OpenRouter response") return reply;
  const normalized = question.toLowerCase();
  if (/ресторан|кафе|поесть|еда/.test(normalized)) {
    return "Для этой поездки лучше выбирать кафе и рестораны рядом с уже добавленными остановками, чтобы не увеличивать время в дороге. Ориентируйтесь на белорусскую кухню, актуальный график работы и средний чек; перед выездом проверьте бронь напрямую у заведения.";
  }
  if (/бюджет|расход|стоим/.test(normalized)) {
    return "Сначала зафиксируйте обязательные расходы на транспорт и проживание, затем распределите питание и активности по дням поездки. Резерв лучше оставить отдельной суммой на непредвиденные расходы.";
  }
  if (/маршрут|точк|останов/.test(normalized)) {
    return "Сначала оставьте обязательные точки маршрута, затем сгруппируйте соседние остановки по дням. Так поездка будет короче и без лишних переездов.";
  }
  return "Я отвечу с учётом маршрута, дат, бюджета и состава текущей поездки. Пожалуйста, уточните вопрос одной фразой.";
}

function cleanVisibleAlesyaText(text: string, question = ""): string {
  let cleaned = text
    .replace(/^\s*[*-]\s*\*\*(.+?)\*\*\s*/gmu, "• $1 ")
    .replace(/\*\*([^*\n]+)\*\*/gu, "$1")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

  const greetingQuestion = /^(?:привет|здравствуй(?:те)?|добрый\s+(?:день|вечер|утро)|hello|hi|hey)[!.,\s]*$/iu.test(question);
  if (!greetingQuestion) {
    cleaned = cleaned
      .replace(/^(?:Привет[!.]?\s*)?(?:Я\s*[—-]\s*)?Алеся,?\s*(?:AI|ИИ)-гид\s+Vandrouka[^\n.!?]*[.!?]?\s*/iu, "")
      .replace(/^Алеся,?\s*(?:AI|ИИ)-гид\s+Vandrouka,?\s*(?:на связи|готова помочь)?[.!]?\s*/iu, "")
      .trim();
  }
  return cleaned;
}

async function fetchAiText(
  question: string,
  aiContext: Record<string, unknown>
): Promise<FetchAiResult | null> {
  try {
    const res = await fetch("/api/ai/group-chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ message: question, aiContext }),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as {
      reply?: string;
      webUsed?: boolean;
      sources?: Array<{ title: string; url?: string }>;
      scopeBlocked?: boolean;
      actions?: AlesyaAction[];
    };
    const rawText = data.reply?.trim();
    if (!rawText) return null;
    const text = cleanVisibleAlesyaText(
      replaceLocalProviderPlaceholder(question, rawText),
      question
    );
    return {
      text,
      webUsed: Boolean(data.webUsed),
      sources: Array.isArray(data.sources) ? data.sources : [],
      scopeBlocked: data.scopeBlocked,
      actions: Array.isArray(data.actions) ? data.actions : [],
    };
  } catch {
    return null;
  }
}

async function resolveTripForAlesya(trip: Trip, livePersist: boolean): Promise<Trip> {
  if (!livePersist) {
    return useTripsStore.getState().trips.find((t) => t.id === trip.id) ?? trip;
  }
  try {
    await useTripsStore.getState().syncTrip(trip.id);
  } catch {
    // local/guest — use store snapshot
  }
  return useTripsStore.getState().trips.find((t) => t.id === trip.id) ?? trip;
}

async function resolveIntent(
  question: string,
  trip: Trip,
  messages: GroupMessage[]
): Promise<ReturnType<typeof detectAlesyaIntent>> {
  const regexIntent = detectAlesyaIntent(question);
  if (regexIntent !== "unknown") return regexIntent;

  try {
    const res = await fetch("/api/ai/alesya-intent", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ message: question, trip, recentMessages: messages }),
    });
    if (!res.ok) return "unknown";
    const data = (await res.json()) as { intent?: ReturnType<typeof detectAlesyaIntent> };
    return data.intent ?? "unknown";
  } catch {
    return "unknown";
  }
}

const ADD_ROUTE_PATTERN =
  /(?<![\p{L}\p{N}])(?:добавь|добавить|включи|включить|закинь|добавим|добавь-ка|поставь|поставить|отметь|отметить|add|include|place|mark)(?![\p{L}\p{N}])/iu;

const AFFIRMATIVE_PATTERN = /^(?:да|давай|хочу|сделай|добавь|конечно|yes|ok|okay)[!.,\s]*$/iu;
const REPLACE_ROUTE_PATTERN = /вместо\s+(.+?)\s+(?:поставь|добавь|включи|отметь)\s+(.+)$/iu;

const PICKUP_PATTERN =
  /(забер[её]м|подбер[её]м|заехать\s+за|подхват|pick\s*up|pickup|friends?|друз)/i;

const KNOWN_TRANSIT_CITIES: Record<string, { name: string; coordinates: [number, number]; country: string }> = {
  москва: { name: "Москва", coordinates: [55.7558, 37.6173], country: "Россия" },
  москвы: { name: "Москва", coordinates: [55.7558, 37.6173], country: "Россия" },
  ташкент: { name: "Ташкент", coordinates: [41.2995, 69.2401], country: "Узбекистан" },
  ташкента: { name: "Ташкент", coordinates: [41.2995, 69.2401], country: "Узбекистан" },
  пекин: { name: "Пекин", coordinates: [39.9042, 116.4074], country: "Китай" },
  пекина: { name: "Пекин", coordinates: [39.9042, 116.4074], country: "Китай" },
  варшава: { name: "Варшава", coordinates: [52.2297, 21.0122], country: "Польша" },
  варшавы: { name: "Варшава", coordinates: [52.2297, 21.0122], country: "Польша" },
  "санкт-петербург": { name: "Санкт-Петербург", coordinates: [59.9311, 30.3609], country: "Россия" },
  спб: { name: "Санкт-Петербург", coordinates: [59.9311, 30.3609], country: "Россия" },
};

function escapeAction(action: AlesyaAction): string {
  return `<!-- ACTION: ${JSON.stringify(action)} -->`;
}

function cityTransitActions(question: string): AlesyaAction[] {
  if (!PICKUP_PATTERN.test(question)) return [];
  const lower = question.toLowerCase();
  const actions: AlesyaAction[] = [];
  const used = new Set<string>();
  for (const [needle, city] of Object.entries(KNOWN_TRANSIT_CITIES)) {
    if (!lower.includes(needle) || used.has(city.name)) continue;
    used.add(city.name);
    actions.push({
      type: "add-transit-stop",
      payload: {
        name: `Подбор друзей: ${city.name}`,
        city: city.name,
        country: city.country,
        coordinates: city.coordinates,
        description: `${city.name} — транзитная точка подбора участников, не туристическая остановка маршрута по Беларуси.`,
      },
    });
  }
  return actions;
}

function extractRequestedPlaceQuery(question: string): string {
  return question
    .replace(/@\s*(алес[яе]|alesya)\s*,?/gi, " ")
    .replace(ADD_ROUTE_PATTERN, " ")
    .replace(/(?<![\p{L}\p{N}])(?:в|на)\s+(?:(?:мою|нашу|эту|текущую)\s+)?поездк[уеу]?(?![\p{L}\p{N}])/giu, " ")
    .replace(/(?<![\p{L}\p{N}])(?:на|в)\s+маршрут[еа]?(?![\p{L}\p{N}])/giu, " ")
    .replace(/(?<![\p{L}\p{N}])(?:(?:перв|втор|треть|четв[её]рт|пят|последн)(?:ым|им|ой|ей)?|\d+\s*[-–]?\s*(?:м|ым|им|й|ой))\s*(?:пунктом|точкой|остановкой)?(?![\p{L}\p{N}])/giu, " ")
    .replace(/(?<![\p{L}\p{N}])(?:еще|ещё|туда|сюда|его|её|это|мне|пожалуйста|плиз|please|route|stop|пунктом|точк[уиа]?|мест[ао]?|локаци[юи])(?![\p{L}\p{N}])/giu, " ")
    .replace(/\d+/g, " ")
    .replace(/^[\s—–-]+|[\s—–-]+$/g, " ")
    .replace(/[!?,.;:()[\]{}"«»]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function extractRequestedRoutePosition(question: string): number | "last" | undefined {
  if (/\bпоследн(?:им|ей|ой)?(?:\s+(?:пунктом|точкой|остановкой))?/iu.test(question)) return "last";
  const words: Array<[RegExp, number]> = [
    [/\bперв(?:ым|ой)?\b/iu, 0],
    [/\bвтор(?:ым|ой)?\b/iu, 1],
    [/\bтреть(?:им|ей)?\b/iu, 2],
    [/\bчетв[её]рт(?:ым|ой)?\b/iu, 3],
    [/\bпят(?:ым|ой)?\b/iu, 4],
  ];
  for (const [pattern, position] of words) {
    if (pattern.test(question)) return position;
  }
  const numeric = question.match(/\b(\d{1,2})\s*[-–]?\s*(?:м|ым|им|й|ой)?\s*(?:пунктом|точкой|остановкой)\b/iu);
  return numeric ? Math.max(0, Number(numeric[1]) - 1) : undefined;
}

function extractRequestedPlaceQueries(question: string): string[] {
  const query = extractRequestedPlaceQuery(question);
  const parts = query
    .split(/\s+(?:и|and)\s+|[,;]+/i)
    .map((part) => part.trim())
    .filter((part) => part.length >= 3);
  return parts.length >= 2 && parts.length <= 4 ? parts : [query];
}

async function findCatalogSuggestions(query: string): Promise<Array<{ name: string; coordinates?: [number, number]; description?: string }>> {
  const searches = [
    query,
    query.replace(/\b(замков|замки|замок|дворцов|дворцы|дворец|музеев|музеи|музей)\b/gi, "").trim(),
    /зам|двор/i.test(query) ? "замок дворец Беларусь" : "",
  ].filter((q, index, arr) => q.length >= 3 && arr.indexOf(q) === index);

  for (const q of searches) {
    try {
      const res = await api.get<{
        items?: Array<{ name: string; coordinates?: [number, number]; description?: string }>;
      }>(`/locations/catalog?q=${encodeURIComponent(q)}&limit=5`, { skipAuth: true });
      const items = (res.items ?? []).filter((item) => {
        const coords = item.coordinates;
        return item.name && Array.isArray(coords) && coords.length === 2 && coords.every(Number.isFinite);
      });
      if (items.length) return items;
    } catch {
      // try next query
    }
  }
  return [];
}

interface GeocodeResponse {
  ok?: boolean;
  hit?: {
    lat?: number;
    lon?: number;
    displayName?: string;
  };
}

async function geocodeBelarusPlace(
  query: string
): Promise<{ name: string; coordinates: [number, number]; description: string } | null> {
  try {
    const response = await api.get<GeocodeResponse>(
      `/geocode?q=${encodeURIComponent(`${query}, Беларусь`)}`,
      { skipAuth: true }
    );
    const lat = Number(response.hit?.lat);
    const lon = Number(response.hit?.lon);
    if (!response.ok || !Number.isFinite(lat) || !Number.isFinite(lon)) return null;

    return {
      name: response.hit?.displayName?.split(",")[0]?.trim() || query.trim(),
      coordinates: [lat, lon],
      description: response.hit?.displayName?.trim() || query.trim(),
    };
  } catch {
    return null;
  }
}

function confirmedPlaceFromHistory(messages: GroupMessage[], currentQuestion = ""): string {
  if (!messages.length) return "";
  let skippedCurrent = false;
  for (const message of [...messages].reverse()) {
    const text = message.text.trim();
    if (!skippedCurrent && currentQuestion && normalizePlaceText(text) === normalizePlaceText(currentQuestion)) {
      skippedCurrent = true;
      continue;
    }

    if (message.type === "ai") {
      const proposal = text.match(
        /добавить\s+[«"]?(.+?)[»"]?\s+(?:в\s+текущую\s+поездку|в\s+(?:ваш\s+)?маршрут)/iu
      );
      if (proposal?.[1]) return proposal[1].trim();
      const quotedPlace = text.match(/(?:место|точку|локацию)\s+[«"](.+?)[»"]/iu);
      if (quotedPlace?.[1]) return quotedPlace[1].trim();
      continue;
    }

    const userText = text.replace(/@\s*(алес[яе]|alesya)\s*,?/giu, " ").trim();
    const questionAboutPlace =
      userText.match(/(?:расскажи\s+(?:про|о)|что\s+(?:есть|посмотреть)\s+(?:в|во))\s+[«"]?(.+?)[»"]?(?:[?.!]|$)/iu) ??
      userText.match(/(?:^|\s)(?:а\s+)?(?:в|во)\s+[«"]?(.+?)[»"]?\s+(?:что|есть|можно|стоит|находится)\b/iu);
    if (questionAboutPlace?.[1]) return questionAboutPlace[1].trim();

    if (ADD_ROUTE_PATTERN.test(userText)) {
      const explicit = extractRequestedPlaceQuery(userText);
      if (explicit.length >= 3) return explicit;
    }
  }
  return "";
}

function normalizePlaceText(value: string): string {
  return value.toLowerCase().replace(/ё/g, "е").replace(/[^a-zа-я0-9]+/gi, " ").replace(/\s+/g, " ").trim();
}

async function deterministicRouteActionReply(
  question: string,
  trip: Trip,
  recentMessages: GroupMessage[]
): Promise<AlesyaReply | null> {
  const confirmedPlace = AFFIRMATIVE_PATTERN.test(question)
    ? confirmedPlaceFromHistory(recentMessages, question)
    : "";
  const effectiveQuestion = confirmedPlace ? `добавь ${confirmedPlace}` : question;

  const replaceMatch = effectiveQuestion.match(REPLACE_ROUTE_PATTERN);
  if (replaceMatch) {
    const oldQuery = replaceMatch[1].trim();
    const newQuery = replaceMatch[2].trim();
    const oldNormalized = normalizePlaceText(oldQuery).replace(/[аяуюеи]$/u, "");
    const currentStop = (trip.routePoints ?? []).find((point) =>
      normalizePlaceText(point.name).includes(oldNormalized)
    );
    if (!currentStop) {
      return { text: `Не нашла «${oldQuery}» в текущем маршруте. Уточните название точки, которую нужно заменить.` };
    }

    const catalog = await findCatalogSuggestions(newQuery);
    const normalizedNew = normalizePlaceText(newQuery);
    const exact = catalog.find((item) => {
      const name = normalizePlaceText(item.name);
      return name.includes(normalizedNew) || normalizedNew.includes(name);
    });
    const replacement = exact ?? (catalog.length === 0 ? await geocodeBelarusPlace(newQuery) : null);
    if (!replacement?.coordinates) {
      return { text: `Не удалось однозначно определить «${newQuery}». Уточните полное название или ближайший город.` };
    }

    return {
      text: `${escapeAction({ type: "remove-stop", payload: { name: currentStop.name } })}\n${escapeAction({
        type: "add-stop",
        payload: {
          name: replacement.name,
          coordinates: replacement.coordinates,
          description: replacement.description ?? "",
        },
      })}\nЗаменяю «${currentStop.name}» на «${replacement.name}».`,
    };
  }

  const transitActions = cityTransitActions(effectiveQuestion);
  if (transitActions.length) {
    const actions = transitActions.map(escapeAction).join("\n");
    const names = transitActions.map((action) => String(action.payload.city ?? action.payload.name)).join(", ");
    return {
      text: `${actions}\nДобавила точки подбора: ${names}. Это транзитные точки, туристические места маршрута всё равно оставляю в Беларуси.`,
    };
  }

  if (!ADD_ROUTE_PATTERN.test(effectiveQuestion)) return null;

  const routePosition = extractRequestedRoutePosition(effectiveQuestion);
  const extractedQuery = extractRequestedPlaceQuery(effectiveQuestion);
  const contextualPlace = extractedQuery.length < 3
    ? confirmedPlaceFromHistory(recentMessages, question)
    : "";
  const query = contextualPlace || extractedQuery;
  const asksForMany = isBulkRouteMutation(effectiveQuestion);
  if (query.length < 3) {
    return { text: "Уточните, какое место нужно добавить в маршрут." };
  }

  const requestedPlaces = contextualPlace ? [contextualPlace] : extractRequestedPlaceQueries(effectiveQuestion);
  if (!asksForMany && requestedPlaces.length > 1) {
    const resolved = await Promise.all(requestedPlaces.map(async (requested) => {
      const matches = await findCatalogSuggestions(requested);
      const normalizedRequested = normalizePlaceText(requested);
      const exact = matches.find((item) => {
        const name = normalizePlaceText(item.name);
        return name.includes(normalizedRequested) || normalizedRequested.includes(name);
      });
      return { requested, exact, matches };
    }));

    if (resolved.every((item) => item.exact)) {
      const exactPlaces = resolved.map((item) => item.exact!);
      const actions = exactPlaces.map((item) => escapeAction({
        type: "add-stop",
        payload: {
          name: item.name,
          coordinates: item.coordinates,
          description: item.description ?? "",
          ...(routePosition !== undefined ? { position: routePosition } : {}),
        },
      })).join("\n");
      return {
        text: `${actions}\nГотово, добавляю в маршрут: ${exactPlaces.map((item) => `«${item.name}»`).join(", ")}.`,
      };
    }

    const unresolved = resolved.filter((item) => !item.exact);
    const variants = unresolved
      .flatMap((item) => item.matches.slice(0, 3).map((match) => `• ${match.name}`))
      .join("\n");
    return {
      text: variants
        ? `Нужно уточнить ${unresolved.map((item) => `«${item.requested}»`).join(", ")}. Нашла такие варианты:\n${variants}`
        : `Не нашла точные точки: ${unresolved.map((item) => `«${item.requested}»`).join(", ")}. Укажите полные названия или ближайший город.`,
    };
  }

  const suggestions = await findCatalogSuggestions(query);
  if (!suggestions.length) {
    const geocoded = await geocodeBelarusPlace(query);
    if (geocoded) {
      return {
        text: `${escapeAction({
          type: "add-stop",
          payload: {
            ...geocoded,
            ...(routePosition !== undefined ? { position: routePosition } : {}),
          },
        })}\nГотово, нашла координаты и добавляю «${geocoded.name}» в маршрут.`,
      };
    }
    return { text: `Не удалось найти подтверждённые координаты для «${query}». Уточните полное название или ближайший город.` };
  }

  const normalizedQuery = normalizePlaceText(query);
  const exact = suggestions.find((item) => {
    const name = normalizePlaceText(item.name);
    return name.includes(normalizedQuery) || normalizedQuery.includes(name);
  });
  if (!asksForMany && exact) {
    return {
      text: `${escapeAction({
        type: "add-stop",
        payload: {
          name: exact.name,
          coordinates: exact.coordinates,
          description: exact.description ?? "",
          ...(routePosition !== undefined ? { position: routePosition } : {}),
        },
      })}\nГотово, добавляю «${exact.name}» в маршрут.`,
    };
  }

  if (asksForMany || suggestions.length > 1) {
    const list = suggestions.slice(0, 4).map((item) => `• ${item.name}`).join("\n");
    return {
      text: `Нашла несколько вариантов, но не буду автоматически добавлять пачку мест без подтверждения.\n${list}\nНапишите: «Алеся, добавь <точное название>».`,
    };
  }

  const item = suggestions[0]!;
  return {
    text: `${escapeAction({
      type: "add-stop",
      payload: {
        name: item.name,
        coordinates: item.coordinates,
        description: item.description ?? "",
        ...(routePosition !== undefined ? { position: routePosition } : {}),
      },
    })}\nГотово, добавляю «${item.name}» в маршрут.`,
  };
}

async function resolveAlesyaResponse(
  question: string,
  trip: Trip,
  recentMessages: GroupMessage[],
  allowWidgetIfReady: boolean,
  surface: AlesyaSurface = "group-chat",
  sectionTitle?: string
): Promise<AlesyaReply> {
  const deterministic = await deterministicRouteActionReply(question, trip, recentMessages);
  if (deterministic) return deterministic;

  const localIntent = detectAlesyaIntent(question);
  const scope = await classifyAlesyaScopeRemote(question, surface);
  if (surface !== "trip-section" && localIntent === "unknown" && !scope.allowed && scope.reply) {
    return { text: scope.reply };
  }

  const intent = localIntent === "unknown"
    ? await resolveIntent(question, trip, recentMessages)
    : localIntent;
  const aiContext = {
    ...buildDialogueAiContext(trip, recentMessages),
    surface,
    ...(sectionTitle ? { sectionTitle } : {}),
  };

  const isShortGreeting = /^(привет|здравствуй(?:те)?|добрый\s+(?:день|вечер|утро)|hello|hi|hey|вітаю|прывітанне|你好)[!,.\s]*$/i.test(question);
  if ((intent === "greeting" || intent === "smalltalk") && (surface !== "trip-section" || isShortGreeting)) {
    return finalizeAlesyaReply(
      buildConversationalFallback(question, trip, recentMessages),
      question,
      trip,
      recentMessages
    );
  }

  if (intent === "summary") {
    const aiResult = await fetchAiText(question, { ...aiContext, mode: "summary" });
    if (aiResult) {
      return finalizeAlesyaReply(
        {
          text: aiResult.text,
          actions: aiResult.actions,
          webUsed: aiResult.webUsed,
          sources: aiResult.sources,
        },
        question,
        trip,
        recentMessages
      );
    }
    return finalizeAlesyaReply(
      buildConversationalFallback(question, trip, recentMessages),
      question,
      trip,
      recentMessages
    );
  }

  const readiness = checkWidgetReadiness(intent, question, trip, recentMessages);

  let catalogFoodBrief = "";
  if (intent === "food") {
    const { buildFoodAlongRoute } = await import("@/lib/alesyaWidgetBuilder");
    const along = await buildFoodAlongRoute(trip, question);
    catalogFoodBrief = along.catalogBrief;
  }

  if (!readiness.ready && readiness.clarifyingQuestion) {
    const aiClarify = await fetchAiText(question, {
      ...aiContext,
      mode: "clarify",
      clarifyingHint: readiness.clarifyingQuestion,
    });
    if (aiClarify) {
      return finalizeAlesyaReply(
        {
          text: aiClarify.text,
          actions: aiClarify.actions,
          webUsed: aiClarify.webUsed,
          sources: aiClarify.sources,
        },
        question,
        trip,
        recentMessages
      );
    }
    return finalizeAlesyaReply(
      buildConversationalFallback(question, trip, recentMessages),
      question,
      trip,
      recentMessages
    );
  }

  const aiResult = await fetchAiText(question, {
    ...aiContext,
    mode: "reply",
    catalogFoodBrief: catalogFoodBrief || undefined,
  });
  if (aiResult) {
    const merged =
      allowWidgetIfReady && readiness.ready
        ? await mergeAiReplyWithWidgets(aiResult.text, question, trip, recentMessages)
        : { text: aiResult.text };

    return finalizeAlesyaReply(
      {
        ...merged,
        actions: aiResult.actions,
        webUsed: aiResult.webUsed,
        sources: aiResult.sources,
      },
      question,
      trip,
      recentMessages
    );
  }

  return finalizeAlesyaReply(
    buildConversationalFallback(question, trip, recentMessages),
    question,
    trip,
    recentMessages
  );
}

async function persistAlesyaResponse(
  tripId: string,
  response: AlesyaReply,
  livePersist: boolean,
  addLocalMessage: (message: GroupMessage) => void
): Promise<void> {
  const fallback = createAlesyaMessage(tripId, response);

  if (!livePersist) {
    addLocalMessage(fallback);
    return;
  }

  const attachmentsForServer = fallback.attachments ?? [];

  try {
    const saved = await api.post<Record<string, unknown>>(`/trips/${tripId}/messages/ai-reply`, {
      text: response.text,
      attachments: attachmentsForServer,
    });
    addLocalMessage(mapApiMessageToGroup(saved));
    void useTripsStore.getState().fetchGroupMessages(tripId);
  } catch (err) {
    console.warn("[Alesya] persist failed:", err);
    if (livePersist) {
      showToast.error("Ответ Алеси не сохранён для группы");
      addLocalMessage({
        ...fallback,
        id: `ai-persist-failed-${tripId}-${Date.now()}`,
        type: "system",
        text: "Ответ Алеси не сохранён для группы. Проверьте соединение и повторите запрос.",
        attachments: undefined,
      });
      return;
    }
    addLocalMessage(fallback);
  }
}

async function finalizeAlesyaReply(
  reply: AlesyaReply,
  question: string,
  trip: Trip,
  messages: GroupMessage[]
): Promise<AlesyaReply> {
  return attachRouteWidgetIfReady(reply, question, trip, messages);
}

async function executeActionsInReply(reply: AlesyaReply, trip: Trip): Promise<AlesyaReply> {
  const extracted = extractAlesyaActions(reply.text);
  const actions = [...(reply.actions ?? []), ...extracted.actions];
  const uniqueActions = actions.filter((action, index, list) =>
    list.findIndex((candidate) => JSON.stringify(candidate) === JSON.stringify(action)) === index
  );
  if (!uniqueActions.length && !extracted.truncated) {
    return { ...reply, text: cleanVisibleAlesyaText(reply.text) };
  }

  const next: AlesyaReply = {
    ...reply,
    text: stripActionsFromReply(reply.text),
    actions: undefined,
  };

  const failures: string[] = [];
  for (const action of uniqueActions) {
    const result = await executeAlesyaAction(action, trip);
    if (!result.success) {
      console.warn("[Alesya] action failed:", action.type, result.error);
      failures.push(result.error ?? action.type);
    }
  }

  if (failures.length) {
    next.text = uniqueActions.length > failures.length
      ? "Часть изменений сохранена, но одну из точек не удалось применить. Уточните её название и повторите."
      : "Не удалось применить изменение к маршруту. Обновите страницу и повторите запрос с точным названием точки.";
  }

  if (extracted.truncated) {
    const hint = "_(Команда обрезалась — повторите запрос короче, я применю изменение.)_";
    next.text = next.text ? `${next.text}\n\n${hint}` : hint;
  }

  return { ...next, text: cleanVisibleAlesyaText(next.text) };
}

export interface TriggerAlesyaReplyOptions {
  text: string;
  trip: Trip;
  recentMessages: GroupMessage[];
  livePersist: boolean;
  onTypingChange: (typing: boolean) => void;
  addLocalMessage: (message: GroupMessage) => void;
}

export async function triggerAlesyaReply({
  text,
  trip,
  recentMessages,
  livePersist,
  onTypingChange,
  addLocalMessage,
}: TriggerAlesyaReplyOptions): Promise<void> {
  if (!messageMentionsAlesya(text)) return;

  const question = stripAlesyaMention(text) || text;
  onTypingChange(true);

  try {
    const freshTrip = await resolveTripForAlesya(trip, livePersist);
    const response = await executeActionsInReply(
      await resolveAlesyaResponse(question, freshTrip, recentMessages, true),
      freshTrip
    );

    await persistAlesyaResponse(freshTrip.id, response, livePersist, addLocalMessage);
  } catch (err) {
    console.warn("[Alesya] reply failed:", err);
    const fallback = buildConversationalFallback(stripAlesyaMention(text) || text, trip, recentMessages);
    await persistAlesyaResponse(trip.id, fallback, livePersist, addLocalMessage);
  } finally {
    onTypingChange(false);
  }
}

export interface InvokeAlesyaWidgetOptions {
  prompt: string;
  trip: Trip;
  recentMessages: GroupMessage[];
  livePersist: boolean;
  onTypingChange: (typing: boolean) => void;
  addLocalMessage: (message: GroupMessage) => void;
}

export async function postAlesyaQuickReply({
  tripId,
  text,
  livePersist,
}: {
  tripId: string;
  text: string;
  livePersist: boolean;
}): Promise<void> {
  await persistAlesyaResponse(
    tripId,
    { text },
    livePersist,
    (message) => useTripsStore.getState().addGroupMessage(tripId, message)
  );
}

export async function invokeAlesyaWidget({
  prompt,
  trip,
  recentMessages,
  livePersist,
  onTypingChange,
  addLocalMessage,
}: InvokeAlesyaWidgetOptions): Promise<void> {
  const question = prompt.trim();
  if (!question) return;

  onTypingChange(true);

  try {
    const freshTrip = await resolveTripForAlesya(trip, livePersist);
    const response = await executeActionsInReply(
      await resolveAlesyaResponse(question, freshTrip, recentMessages, true),
      freshTrip
    );
    await persistAlesyaResponse(freshTrip.id, response, livePersist, addLocalMessage);
  } catch (err) {
    console.warn("[Alesya] widget invoke failed:", err);
    const fallback = buildConversationalFallback(question, trip, recentMessages);
    await persistAlesyaResponse(trip.id, fallback, livePersist, addLocalMessage);
  } finally {
    onTypingChange(false);
  }
}

/** Trip workspace section assistant — travel questions via group-chat API */
export async function fetchTripSectionAlesyaReply(
  question: string,
  trip: Trip,
  sectionTitle: string,
  recentMessages: GroupMessage[] = []
): Promise<{ text: string; sources?: Array<{ title: string; url?: string }> }> {
  const reply = await executeActionsInReply(
    await resolveAlesyaResponse(question, trip, recentMessages, false, "trip-section", sectionTitle),
    trip
  );
  return { text: reply.text };
}
