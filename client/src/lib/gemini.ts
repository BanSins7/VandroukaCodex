/**
 * Gemini используется только через серверный API route.
 * Этот файл — клиентская заглушка для обратной совместимости.
 * Реальные вызовы идут через /api/ai/chat
 */
export async function getAlesyaRecommendation(
  prompt: string,
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  context?: unknown
): Promise<string> {
  try {
    const res = await fetch("/api/ai/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        message: prompt,
        conversationHistory: [],
      }),
    });
    if (!res.ok) throw new Error("API error");
    const data = await res.json();
    return data.reply;
  } catch {
    return "Извините, сервис временно недоступен.";
  }
}
