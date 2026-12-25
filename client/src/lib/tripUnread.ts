import type { Trip } from "../types/trip";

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
