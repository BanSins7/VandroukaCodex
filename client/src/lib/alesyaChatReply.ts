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
} from "@/lib/alesyaActions";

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
    };
    const text = data.reply?.trim();
    if (!text) return null;
    return {
      text,
      webUsed: Boolean(data.webUsed),
      sources: Array.isArray(data.sources) ? data.sources : [],
      scopeBlocked: data.scopeBlocked,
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

async function resolveAlesyaResponse(
  question: string,
  trip: Trip,
  recentMessages: GroupMessage[],
  allowWidgetIfReady: boolean
): Promise<AlesyaReply> {
  const scope = await classifyAlesyaScopeRemote(question, "group-chat");
  if (!scope.allowed && scope.reply) {
    return { text: scope.reply };
  }

  const intent = await resolveIntent(question, trip, recentMessages);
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
  } catch (err) {
    console.warn("[Alesya] persist failed, showing locally:", err);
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
  if (!extracted.actions.length && !extracted.truncated) return reply;

  const next: AlesyaReply = {
    ...reply,
    text: stripActionsFromReply(reply.text),
  };

  for (const action of extracted.actions) {
    const result = await executeAlesyaAction(action, trip);
    if (!result.success) {
      console.warn("[Alesya] action failed:", action.type, result.error);
    }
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
