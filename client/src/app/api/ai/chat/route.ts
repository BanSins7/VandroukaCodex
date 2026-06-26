import { NextRequest } from "next/server";
import { formatRagContext, retrieveTourismKnowledge } from "@/lib/server/rag";
import {
  isOpenRouterConfigured,
  requestOpenRouter,
  type OpenRouterMessage,
} from "@/lib/server/openrouter";

export async function POST(req: NextRequest) {
  if (!isOpenRouterConfigured()) {
    return new Response(
      JSON.stringify({ error: "OPENROUTER_API_KEY is not configured" }),
      { status: 500, headers: { "Content-Type": "application/json" } }
    );
  }

  try {
    const { message, conversationHistory, context } = await req.json();

    const retrieved = retrieveTourismKnowledge([
      message,
      context?.currentRoute,
      ...(context?.routePoints ?? []),
      ...(context?.activities ?? []),
    ].filter(Boolean).join(" "));

let systemPrompt = `Ты — Алеся, AI-гид платформы Vandrouka по путешествиям в Беларуси.
Называй себя только Алеся или AI-гид Vandrouka. Отвечай на языке пользователя.
Не начинай каждый ответ с представления; если пользователь спрашивает имя, отвечай: «Я Алеся».
Помогай с маршрутами, природными территориями, транспортом, проживанием и событиями.
Используй материалы базы знаний ниже. Для меняющихся данных (расписание, цена, событие, режим работы) не выдумывай факты: дай официальный источник и попроси перепроверить перед поездкой.
Когда ответ опирается на материал, ставь ссылку в Markdown и копируй URL источника точно, без изменения домена или пути. Будь конкретной и компактной.

БАЗА ЗНАНИЙ:
${formatRagContext(retrieved)}`;

    if (context?.group) {
      const g = context.group;
      systemPrompt += `\n\nКонтекст группы:
- Участников: ${g.memberCount}
- Дата поездки: ${g.startDate ? `${g.startDate}${g.endDate ? ` — ${g.endDate}` : ""}` : "не указана"}
- Описание: ${g.description || "не указано"}`;
    }

    if (context?.activities?.length) {
      systemPrompt += `\n\nВыбранные активности из планировщика: ${context.activities.join(", ")}`;
    }

    if (context?.currentRoute) {
      systemPrompt += `\n\nТекущий маршрут группы: ${context.currentRoute}`;
    }

    if (context?.routePoints?.length) {
      systemPrompt += `\n\nТочки маршрута: ${context.routePoints.join(", ")}`;
    }

    const history = (conversationHistory || [])
      .filter((item: OpenRouterMessage) => item?.role && typeof item.content === "string")
      .slice(-10) as OpenRouterMessage[];
    const openRouterRes = await requestOpenRouter({
      messages: [
        { role: "system", content: systemPrompt },
        ...history,
        { role: "user", content: message },
      ],
      temperature: 0.45,
      maxCompletionTokens: 1200,
      stream: true,
    });

    if (!openRouterRes.ok) {
      throw new Error(`OpenRouter API error: ${openRouterRes.status}`);
    }

    return new Response(openRouterRes.body, {
      headers: {
        "Content-Type": "text/event-stream",
        "Cache-Control": "no-cache",
        "X-Accel-Buffering": "no",
      },
    });
  } catch (error) {
    console.error("[Alesya chat] error:", error);
    return new Response(
      `data: ${JSON.stringify({ choices: [{ delta: { content: "Извините, сервис временно недоступен. Попробуйте ещё раз." } }] })}\n\ndata: [DONE]\n\n`,
      {
        headers: {
          "Content-Type": "text/event-stream",
          "Cache-Control": "no-cache",
        },
      }
    );
  }
}
