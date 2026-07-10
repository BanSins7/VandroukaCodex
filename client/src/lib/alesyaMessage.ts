import type { ChatAttachment, GroupMessage } from "@/store/tripsStore";
import { ALESYA_ID, ALESYA_NAME } from "./alesyaMentions";
import type { AlesyaAction } from "./alesyaActions";

export interface AlesyaSource {
  title: string;
  url?: string;
}

export interface AlesyaReply {
  text: string;
  actions?: AlesyaAction[];
  attachments?: ChatAttachment[];
  /** Sources surfaced from RAG / web search (Wikipedia, DuckDuckGo, etc.) */
  sources?: AlesyaSource[];
  /** True when the backend fell back to a live web search */
  webUsed?: boolean;
}

export function createAlesyaMessage(tripId: string, response: AlesyaReply): GroupMessage {
  const attachments: ChatAttachment[] = [...(response.attachments ?? [])];
  if (response.webUsed && response.sources && response.sources.length > 0) {
    attachments.push({
      type: "sources",
      sources: response.sources,
    });
  }

  return {
    id: `ai-${tripId}-${Date.now()}`,
    userId: ALESYA_ID,
    userName: ALESYA_NAME,
    text: response.text,
    timestamp: new Date().toISOString(),
    type: "ai",
    attachments: attachments.length > 0 ? attachments : undefined,
    reactions: [],
  };
}
