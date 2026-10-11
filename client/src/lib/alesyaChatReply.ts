import type { GroupMessage, Trip } from "@/store/tripsStore";
import { useTripsStore } from "@/store/tripsStore";
import { getAccessToken } from "@/lib/apiClient";
import { ALESYA_ID, ALESYA_MENTION, stripAlesyaMention } from "@/lib/alesyaMentions";
import { createAlesyaMessage, type AlesyaReply } from "@/lib/alesyaMessage";
import { buildDialogueAiContext } from "@/lib/alesyaDialogue";
import type { AlesyaSurface } from "@/lib/alesyaCore";
import { detectAlesyaLanguage, localizedAlesyaUnavailable } from "@/lib/alesyaLocalization";
import i18n from "@/i18n/config";
import { showToast } from "@/lib/toast";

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
  savedMessage?: Record<string, unknown>;
}

function cleanVisibleAlesyaText(text: string, question = ""): string {
  let cleaned = text
    .replace(/<!--\s*ACTION:[\s\S]*?-->/giu, "")
    .replace(/^\s*[*-]\s*\*\*(.+?)\*\*\s*/gmu, "• $1 ")
    .replace(/\*\*([^*\n]+)\*\*/gu, "$1")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

  const greetingQuestion = /^(?:привет|здравствуй(?:те)?|добрый\s+(?:день|вечер|утро)|hello|hi|hey)[!.,\s]*$/iu.test(question);
  if (!greetingQuestion) {
    cleaned = cleaned
      .replace(/^(?:Привет[!.]?\s*)?(?:Я\s*[—-]\s*)?Алеся,?\s*(?:AI|ИИ)-гид\s+(?:Vandrouka|BELTRIP)[^\n.!?]*[.!?]?\s*/iu, "")
      .replace(/^Алеся,?\s*(?:AI|ИИ)-гид\s+(?:Vandrouka|BELTRIP),?\s*(?:на связи|готова помочь)?[.!]?\s*/iu, "")
      .trim();
  }

  // Never expose internal source coverage as "not in our catalog/database".
  // The model is already instructed not to do this; this is a final UI guard.
  const coverageFallback = {
    ru: "Не удалось подтвердить такую информацию.",
    be: "Не ўдалося пацвердзіць такую інфармацыю.",
    en: "I couldn't verify that information.",
    zh: "未能确认该信息。",
  }[detectAlesyaLanguage(question, i18n.language)];
  cleaned = cleaned
    .replace(/[^.!?\n]*(?:нет|не\s+найден\w*|не\s+содерж\w*|отсутств\w*)[^.!?\n]*(?:в\s+)?(?:наш(?:ем|ей)\s+)?(?:каталог\w*|базе(?:\s+данных)?)[^.!?\n]*[.!?]?/giu, coverageFallback)
    .replace(/(?:в\s+)?(?:наш(?:ем|ей)\s+)?(?:каталог\w*|базе(?:\s+данных)?)[^.!?\n]*(?:нет|не\s+найден\w*|не\s+содерж\w*|отсутств\w*)[^.!?\n]*[.!?]?/giu, coverageFallback)
    .replace(/[^.!?\n]*(?:not\s+(?:in|found\s+in)|isn['’]?t\s+in|doesn['’]?t\s+(?:exist\s+in|contain)|has\s+no|no\s+[^.!?\n]{0,40}\s+in)[^.!?\n]*(?:catalog|database)[^.!?\n]*[.!?]?/giu, coverageFallback)
    .replace(/[^。！？\n]*(?:目录|数据库)[^。！？\n]*(?:没有|未找到|不存在)[^。！？\n]*[。！？]?/gu, coverageFallback)
    .trim();

  return cleaned;
}

async function fetchAiText(question: string, aiContext: Record<string, unknown>): Promise<FetchAiResult | null> {
  try {
    const accessToken = getAccessToken();
    const res = await fetch("/api/ai/group-chat", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
      },
      body: JSON.stringify({ message: question, aiContext }),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as {
      reply?: string;
      webUsed?: boolean;
      sources?: Array<{ title: string; url?: string }>;
      scopeBlocked?: boolean;
      savedMessage?: Record<string, unknown>;
    };
    const rawText = data.reply?.trim();
    if (!rawText) return null;
    return {
      text: cleanVisibleAlesyaText(rawText, question),
      webUsed: Boolean(data.webUsed),
      sources: Array.isArray(data.sources) ? data.sources : [],
      scopeBlocked: data.scopeBlocked,
      savedMessage: data.savedMessage,
    };
  } catch {
    return null;
  }
}

async function resolveTripForAlesya(trip: Trip, livePersist: boolean): Promise<Trip> {
  if (!livePersist) return useTripsStore.getState().trips.find((t) => t.id === trip.id) ?? trip;
  try {
    await useTripsStore.getState().syncTrip(trip.id);
  } catch {
    // Use the latest local snapshot if backend refresh is temporarily unavailable.
  }
  return useTripsStore.getState().trips.find((t) => t.id === trip.id) ?? trip;
}

function safeFallbackText(question: string): string {
  const locale = detectAlesyaLanguage(question, i18n.language);
  return localizedAlesyaUnavailable(locale);
}

async function resolveAlesyaResponse(
  question: string,
  trip: Trip,
  recentMessages: GroupMessage[],
  surface: AlesyaSurface,
  sectionTitle?: string,
  currentUserId?: string,
  livePersist = false,
): Promise<AlesyaReply & { savedMessage?: Record<string, unknown> }> {
  const aiContext = {
    ...buildDialogueAiContext(trip, recentMessages, currentUserId, question),
    surface,
    persistToGroupChat: livePersist && surface === "group-chat",
    ...(sectionTitle ? { sectionTitle } : {}),
  };
  const result = await fetchAiText(question, aiContext);
  if (!result) return { text: safeFallbackText(question) };
  return {
    text: result.text,
    webUsed: result.webUsed,
    sources: result.sources,
    savedMessage: result.savedMessage,
  };
}

async function persistAlesyaResponse(
  tripId: string,
  response: AlesyaReply & { savedMessage?: Record<string, unknown> },
  livePersist: boolean,
  addLocalMessage: (message: GroupMessage) => void
): Promise<void> {
  if (!livePersist) {
    addLocalMessage(createAlesyaMessage(tripId, response));
    return;
  }
  // The browser never supplies authoritative AI text to the backend. Only the
  // server-confirmed message returned by the trusted Next AI endpoint is shown.
  if (response.savedMessage?.id && response.savedMessage.type === "ai") {
    addLocalMessage(mapApiMessageToGroup(response.savedMessage));
    void useTripsStore.getState().fetchGroupMessages(tripId);
    return;
  }
  showToast.error("Ответ Алеси не сохранён для группы");
  addLocalMessage({
    ...createAlesyaMessage(tripId, response),
    id: `ai-persist-failed-${tripId}-${Date.now()}`,
    type: "system",
    text: "Ответ Алеси не сохранён для группы. Проверьте соединение и повторите запрос.",
    attachments: undefined,
  });
}

export interface TriggerAlesyaReplyOptions {
  text: string;
  trip: Trip;
  recentMessages: GroupMessage[];
  livePersist: boolean;
  currentUserId?: string;
  onTypingChange: (typing: boolean) => void;
  addLocalMessage: (message: GroupMessage) => void;
}

export async function triggerAlesyaReply({
  text,
  trip,
  recentMessages,
  livePersist,
  currentUserId,
  onTypingChange,
  addLocalMessage,
}: TriggerAlesyaReplyOptions): Promise<void> {
  if (!messageMentionsAlesya(text)) return;
  const question = stripAlesyaMention(text) || text;
  onTypingChange(true);
  try {
    const freshTrip = await resolveTripForAlesya(trip, livePersist);
    const response = await resolveAlesyaResponse(question, freshTrip, recentMessages, "group-chat", undefined, currentUserId, livePersist);
    await persistAlesyaResponse(freshTrip.id, response, livePersist, addLocalMessage);
  } catch (err) {
    console.warn("[Alesya] reply failed:", err);
    await persistAlesyaResponse(trip.id, { text: safeFallbackText(question) }, livePersist, addLocalMessage);
  } finally {
    onTypingChange(false);
  }
}

export interface InvokeAlesyaWidgetOptions {
  prompt: string;
  trip: Trip;
  recentMessages: GroupMessage[];
  livePersist: boolean;
  currentUserId?: string;
  onTypingChange: (typing: boolean) => void;
  addLocalMessage: (message: GroupMessage) => void;
}

export async function postAlesyaQuickReply({ tripId, text, livePersist }: { tripId: string; text: string; livePersist: boolean }): Promise<void> {
  if (!livePersist) {
    useTripsStore.getState().addGroupMessage(tripId, createAlesyaMessage(tripId, { text }));
    return;
  }
  const trip = useTripsStore.getState().trips.find((item) => item.id === tripId);
  if (!trip) {
    showToast.error("Поездка недоступна. Ответ Алеси не сохранён.");
    return;
  }
  const response = await resolveAlesyaResponse(text, trip, [], "group-chat", undefined, undefined, true);
  await persistAlesyaResponse(tripId, response, true, (message) => useTripsStore.getState().addGroupMessage(tripId, message));
}

export async function invokeAlesyaWidget({
  prompt,
  trip,
  recentMessages,
  livePersist,
  currentUserId,
  onTypingChange,
  addLocalMessage,
}: InvokeAlesyaWidgetOptions): Promise<void> {
  const question = prompt.trim();
  if (!question) return;
  onTypingChange(true);
  try {
    const freshTrip = await resolveTripForAlesya(trip, livePersist);
    const response = await resolveAlesyaResponse(question, freshTrip, recentMessages, "group-chat", undefined, currentUserId, livePersist);
    await persistAlesyaResponse(freshTrip.id, response, livePersist, addLocalMessage);
  } catch (err) {
    console.warn("[Alesya] widget invoke failed:", err);
    await persistAlesyaResponse(trip.id, { text: safeFallbackText(question) }, livePersist, addLocalMessage);
  } finally {
    onTypingChange(false);
  }
}

/** Dedicated trip guide — same travel scope and semantic pipeline as group chat. */
export async function fetchTripSectionAlesyaReply(
  question: string,
  trip: Trip,
  sectionTitle: string,
  recentMessages: GroupMessage[] = [],
  currentUserId?: string,
): Promise<{ text: string; sources?: Array<{ title: string; url?: string }> }> {
  const reply = await resolveAlesyaResponse(question, trip, recentMessages, "trip-section", sectionTitle, currentUserId);
  return { text: reply.text };
}
