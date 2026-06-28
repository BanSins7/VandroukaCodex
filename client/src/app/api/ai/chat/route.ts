import { NextRequest } from "next/server";
import { createChatCompletion, isAiConfigured } from "@/lib/aiProvider";
import { appendRagToSystemPrompt } from "@/lib/ragContext";

export async function POST(req: NextRequest) {
  if (!isAiConfigured()) {
    return new Response(
      JSON.stringify({ error: "AI API key not configured" }),
      { status: 500, headers: { "Content-Type": "application/json" } }
    );
  }

  try {
    const { message, conversationHistory, context } = await req.json();

    let systemPrompt = `Ты — AI-гид Vandrouka. Ты дружелюбный AI-гид по Беларуси от платформы Vandrouka.
Когда тебя спрашивают как тебя зовут или кто ты — отвечай, что ты AI-гид Vandrouka.
Никогда не называй себя другим именем (не Claude, не Assistant, не AI-помощник и т.д.) — только AI-гид Vandrouka.
Помогаешь планировать путешествия: маршруты, места, бюджет, советы.
Отвечай на русском языке. Будь конкретным и полезным.`;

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

    systemPrompt = await appendRagToSystemPrompt(
      systemPrompt,
      message,
      context?.tripId as string | undefined
    );

    const aiRes = await createChatCompletion({
      messages: [
        { role: "system", content: systemPrompt },
        ...(conversationHistory || []),
        { role: "user", content: message },
      ],
      temperature: 0.8,
      max_tokens: 1000,
      stream: true,
    });

    if (!aiRes.ok) {
      throw new Error(`AI API error: ${aiRes.statusText}`);
    }

    return new Response(aiRes.body, {
      headers: {
        "Content-Type": "text/event-stream",
        "Cache-Control": "no-cache",
        "X-Accel-Buffering": "no",
      },
    });
  } catch (error) {
    console.error("Chat error:", error);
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
