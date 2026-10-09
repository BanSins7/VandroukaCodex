/** Never allow client-provided conversation history to introduce system/developer roles. */
export function safeAlesyaConversationHistory(history: unknown): Array<{ role: "user" | "assistant"; content: string }> {
  if (!Array.isArray(history)) return [];
  return history
    .filter((entry): entry is { role: "user" | "assistant"; content: string } =>
      Boolean(entry && typeof entry === "object" &&
        (entry.role === "user" || entry.role === "assistant") &&
        typeof entry.content === "string" && entry.content.trim()))
    .slice(-16)
    .map((entry) => ({ role: entry.role, content: entry.content.slice(0, 3000) }));
}

