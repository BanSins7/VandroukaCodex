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
    };
    const text = data.reply?.trim();
    if (!text) return null;
    return {
      text,
      webUsed: Boolean(data.webUsed),
      sources: Array.isArray(data.sources) ? data.sources : [],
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

async function resolveAlesyaResponse(
  question: string,
  trip: Trip,
  recentMessages: GroupMessage[],
  /** Quick-pick tiles may show widget when context is already sufficient */
  allowWidgetIfReady: boolean
): Promise<AlesyaReply> {
  const intent = detectAlesyaIntent(question);

  if (intent === "greeting" || intent === "smalltalk") {
    return finalizeAlesyaReply(
      buildConversationalFallback(question, trip, recentMessages),
      question,
      trip,
      recentMessages
    );
  }

  if (intent === "summary") {
    const aiContext = {
      ...buildDialogueAiContext(trip, recentMessages),
      mode: "summary",
    };
    const aiResult = await fetchAiText(question, aiContext);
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
  const aiContext = buildDialogueAiContext(trip, recentMessages);

  // Not enough context → clarify first, no widget dump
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

  const aiResult = await fetchAiText(question, { ...aiContext, mode: "reply" });
  if (aiResult) {
    const merged =
      allowWidgetIfReady && readiness.ready
        ? mergeAiReplyWithWidgets(aiResult.text, question, trip, recentMessages)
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
    const response = await resolveAlesyaResponse(question, freshTrip, recentMessages, true);
    await persistAlesyaResponse(freshTrip.id, response, livePersist, addLocalMessage);
  } catch (err) {
    console.warn("[Alesya] reply failed:", err);
    const fallback = buildConversationalFallback(stripAlesyaMention(text) || text, trip, recentMessages);
    await persistAlesyaResponse(trip.id, fallback, livePersist, addLocalMessage);
  } finally {
    onTypingChange(false);
  }
}

/** Quick-pick tile — clarify first if needed, otherwise open widget. */
export interface InvokeAlesyaWidgetOptions {
  prompt: string;
  trip: Trip;
  recentMessages: GroupMessage[];
  livePersist: boolean;
  onTypingChange: (typing: boolean) => void;
  addLocalMessage: (message: GroupMessage) => void;
}

/** Short confirmation after a widget tap (hotel vote, restaurant pick, etc.). */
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
    const response = await resolveAlesyaResponse(question, freshTrip, recentMessages, true);
    await persistAlesyaResponse(freshTrip.id, response, livePersist, addLocalMessage);
  } catch (err) {
    console.warn("[Alesya] widget invoke failed:", err);
    const fallback = buildConversationalFallback(question, trip, recentMessages);
    await persistAlesyaResponse(trip.id, fallback, livePersist, addLocalMessage);
  } finally {
    onTypingChange(false);
  }
}
