import type { ChatAttachment, GroupMessage, Trip } from "@/store/tripsStore";
import { ALESYA_ID, ALESYA_NAME, ALESYA_MENTION, stripAlesyaMention } from "./alesyaMentions";
import {
  buildConversationalFallback,
} from "@/lib/alesyaDialogue";

export interface MockAlesyaResponse {
  text: string;
  attachments?: ChatAttachment[];
}

export const USE_MOCK_ALESYA = true;

export function generateMockAlesyaResponse(
  question: string,
  trip: Trip,
  recentMessages: GroupMessage[]
): MockAlesyaResponse {
  return buildConversationalFallback(question, trip, recentMessages);
}

export function createAlesyaMessage(tripId: string, response: MockAlesyaResponse): GroupMessage {
  return {
    id: `ai-${tripId}-${Date.now()}`,
    userId: ALESYA_ID,
    userName: ALESYA_NAME,
    text: response.text,
    timestamp: new Date().toISOString(),
    type: "ai",
    attachments: response.attachments,
    reactions: [],
  };
}

export function handleMockAlesyaMention(
  text: string,
  trip: Trip,
  recentMessages: GroupMessage[],
  addMessage: (msg: GroupMessage) => void,
  onTypingChange: (typing: boolean) => void
): void {
  if (!ALESYA_MENTION.test(text)) return;

  const question = stripAlesyaMention(text) || text;
  onTypingChange(true);

  const delay = 900 + Math.random() * 600;
  setTimeout(() => {
    const response = generateMockAlesyaResponse(question, trip, recentMessages);
    addMessage(createAlesyaMessage(trip.id, response));
    onTypingChange(false);
  }, delay);
}
