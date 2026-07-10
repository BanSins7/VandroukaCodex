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
import { classifyAlesyaScopeRemote } from "@/lib/alesyaCore";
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
    const text = data.reply?.trim();
    if (!text) return null;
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
  /\b(добавь|добавить|включи|включить|закинь|добавим|добавь-ка|add|include)\b/i;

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
    .replace(/\b(еще|ещё|туда|сюда|пожалуйста|плиз|please|route|stop|мест[ао]?|локаци[юи])\b/gi, " ")
    .replace(/\d+/g, " ")
    .replace(/[!?.,:;()[\]{}"«»]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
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

function normalizePlaceText(value: string): string {
  return value.toLowerCase().replace(/ё/g, "е").replace(/[^a-zа-я0-9]+/gi, " ").replace(/\s+/g, " ").trim();
}

async function deterministicRouteActionReply(question: string): Promise<AlesyaReply | null> {
  const transitActions = cityTransitActions(question);
  if (transitActions.length) {
    const actions = transitActions.map(escapeAction).join("\n");
    const names = transitActions.map((action) => String(action.payload.city ?? action.payload.name)).join(", ");
    return {
      text: `${actions}\nДобавила точки подбора: ${names}. Это транзитные точки, туристические места маршрута всё равно оставляю в Беларуси.`,
    };
  }

  if (!ADD_ROUTE_PATTERN.test(question)) return null;

  const query = extractRequestedPlaceQuery(question);
  const asksForMany = isBulkRouteMutation(question);
  if (query.length < 3) return null;

  const suggestions = await findCatalogSuggestions(query);
  if (!suggestions.length) {
    return {
      text:
        "Не нашла надёжную точку в каталоге под этот запрос, поэтому ничего не добавляю вслепую. Напишите точное название места или город рядом — добавлю с координатами.",
    };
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
      },
    })}\nГотово, добавляю «${item.name}» в маршрут.`,
  };
}

async function resolveAlesyaResponse(
  question: string,
  trip: Trip,
  recentMessages: GroupMessage[],
  allowWidgetIfReady: boolean
): Promise<AlesyaReply> {
  const deterministic = await deterministicRouteActionReply(question);
  if (deterministic) return deterministic;

  const localIntent = detectAlesyaIntent(question);
  const scope = await classifyAlesyaScopeRemote(question, "group-chat");
  if (localIntent === "unknown" && !scope.allowed && scope.reply) {
    return { text: scope.reply };
  }

  const intent = localIntent === "unknown"
    ? await resolveIntent(question, trip, recentMessages)
    : localIntent;
  const aiContext = buildDialogueAiContext(trip, recentMessages);

  if (intent === "greeting" || intent === "smalltalk") {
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
  if (!uniqueActions.length && !extracted.truncated) return reply;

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
    next.text = `${next.text}\n\nНе применила изменение: ${failures.join("; ")}. Уточните данные и повторите.`.trim();
  }

  if (extracted.truncated) {
    const hint = "_(Команда обрезалась — повторите запрос короче, я применю изменение.)_";
    next.text = next.text ? `${next.text}\n\n${hint}` : hint;
  }

  return next;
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
  sectionTitle: string
): Promise<{ text: string; sources?: Array<{ title: string; url?: string }> }> {
  const scope = await classifyAlesyaScopeRemote(question, "trip-section");
  if (!scope.allowed && scope.reply) {
    return { text: scope.reply };
  }

  const aiContext = {
    ...buildDialogueAiContext(trip, []),
    mode: "reply",
    sectionTitle,
    locale: typeof document !== "undefined" ? document.documentElement.lang : "ru",
  };

  const result = await fetchAiText(question, aiContext);
  if (result) {
    const reply = await executeActionsInReply({ text: result.text }, trip);
    return { text: reply.text, sources: result.sources };
  }

  return {
    text: "Не удалось получить ответ. Попробуйте ещё раз или уточните вопрос про поездку.",
  };
}
