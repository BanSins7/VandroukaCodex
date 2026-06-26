import { NextRequest } from "next/server";
import { formatRagContext, ragSources, retrieveTourismKnowledge } from "@/lib/server/rag";
import {
  isOpenRouterConfigured,
  readOpenRouterText,
  requestOpenRouter,
} from "@/lib/server/openrouter";

export async function POST(req: NextRequest) {
  if (!isOpenRouterConfigured()) {
    return Response.json({ error: "OPENROUTER_API_KEY not configured" }, { status: 500 });
  }

  try {
    const { message, aiContext } = await req.json();

    const retrieved = retrieveTourismKnowledge([
      message,
      aiContext?.destination,
      ...(aiContext?.places ?? []),
    ].filter(Boolean).join(" "));

    let systemPrompt = `Ты — Алеся, AI-гид Vandrouka по Беларуси.
Отвечай на языке пользователя кратко и по делу, как участник группового чата.
Опирайся на базу знаний. Для расписаний, цен, режима работы и событий давай официальный URL и предупреждай перепроверить актуальность.

БАЗА ЗНАНИЙ:
${formatRagContext(retrieved)}`;

    if (aiContext?.tripName) {
      systemPrompt += `\n\nПоездка: "${aiContext.tripName}"`;
    }
    if (aiContext?.memberCount) {
      systemPrompt += `\nУчастников группы: ${aiContext.memberCount}`;
    }
    if (aiContext?.startDate) {
      systemPrompt += `\nДаты: ${aiContext.startDate}${aiContext.endDate ? ` — ${aiContext.endDate}` : ""}`;
    }
    if (aiContext?.destination) {
      systemPrompt += `\nМаршрут: ${aiContext.destination}`;
    }
    if (aiContext?.places?.length) {
      systemPrompt += `\nВыбранные места: ${aiContext.places.join(", ")}`;
    }

    const openRouterRes = await requestOpenRouter({
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user", content: message },
      ],
      temperature: 0.4,
      maxCompletionTokens: 650,
    });

    const reply = await readOpenRouterText(openRouterRes);

    return Response.json({ reply: reply || "Не удалось получить ответ.", sources: ragSources(retrieved) });
  } catch (err) {
    console.error("[group-chat AI] error:", err);
    return Response.json({ error: "Internal error" }, { status: 500 });
  }
}
