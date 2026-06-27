import type { GroupMessage, Trip } from "@/store/tripsStore";
import { api } from "@/lib/apiClient";
import { ALESYA_MENTION, stripAlesyaMention } from "@/lib/alesyaMentions";
import {
  createAlesyaMessage,
  type MockAlesyaResponse,
} from "@/lib/mockAlesyaHandler";
import {
  buildConversationalFallback,
  buildDialogueAiContext,
  checkWidgetReadiness,
  detectAlesyaIntent,
  mergeAiReplyWithWidgets,
} from "@/lib/alesyaDialogue";

export function messageMentionsAlesya(text: string): boolean {
  return ALESYA_MENTION.test(text);
}

function mapApiMessageToGroup(m: Record<string, unknown>): GroupMessage {
  return {
    id: String(m.id),
    userId: String(m.user_id ?? "ai-guide"),
    userName: String(m.user_name ?? "Алеся"),
    text: String(m.text ?? ""),
    timestamp: String(m.created_at ?? new Date().toISOString()),
    type: (m.type as GroupMessage["type"]) ?? "ai",
    reactions: (m.reactions as GroupMessage["reactions"]) ?? [],
    attachments: (m.attachments as GroupMessage["attachments"]) ?? undefined,
  };
}

async function fetchAiText(
  question: string,
  aiContext: Record<string, unknown>
): Promise<string | null> {
  try {
    const res = await fetch("/api/ai/group-chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ message: question, aiContext }),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { reply?: string };
    return data.reply?.trim() || null;
  } catch {
    return null;
  }
}

async function resolveAlesyaResponse(
  question: string,
  trip: Trip,
  recentMessages: GroupMessage[],
  /** Quick-pick tiles may show widget when context is already sufficient */
  allowWidgetIfReady: boolean
): Promise<MockAlesyaResponse> {
  const intent = detectAlesyaIntent(question);

  if (intent === "greeting" || intent === "smalltalk") {
    return buildConversationalFallback(question, trip, recentMessages);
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
      return { text: aiClarify };
    }
    return buildConversationalFallback(question, trip, recentMessages);
  }

  const aiText = await fetchAiText(question, { ...aiContext, mode: "reply" });
  if (aiText) {
    if (allowWidgetIfReady && readiness.ready) {
      return mergeAiReplyWithWidgets(aiText, question, trip, recentMessages);
    }
    return { text: aiText };
  }

  return buildConversationalFallback(question, trip, recentMessages);
}

async function persistAlesyaResponse(
  tripId: string,
  response: MockAlesyaResponse,
  livePersist: boolean,
  addLocalMessage: (message: GroupMessage) => void
): Promise<void> {
  const fallback = createAlesyaMessage(tripId, response);

  if (!livePersist) {
    addLocalMessage(fallback);
    return;
  }

  try {
    const saved = await api.post<Record<string, unknown>>(`/trips/${tripId}/messages/ai-reply`, {
      text: response.text,
      attachments: response.attachments ?? [],
    });
    addLocalMessage(mapApiMessageToGroup(saved));
  } catch (err) {
    console.warn("[Alesya] persist failed, showing locally:", err);
    addLocalMessage(fallback);
  }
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
    const response = await resolveAlesyaResponse(question, trip, recentMessages, true);
    await persistAlesyaResponse(trip.id, response, livePersist, addLocalMessage);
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
    const response = await resolveAlesyaResponse(question, trip, recentMessages, true);
    await persistAlesyaResponse(trip.id, response, livePersist, addLocalMessage);
  } catch (err) {
    console.warn("[Alesya] widget invoke failed:", err);
    const fallback = buildConversationalFallback(question, trip, recentMessages);
    await persistAlesyaResponse(trip.id, fallback, livePersist, addLocalMessage);
  } finally {
    onTypingChange(false);
  }
}
