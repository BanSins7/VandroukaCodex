import { NextRequest } from "next/server";

const GROQ_API_KEY = process.env.GROQ_API_KEY;
const GROQ_API_URL = "https://api.groq.com/openai/v1/chat/completions";

async function formatDevRagContext(query: string, limit: number, maxChars: number): Promise<string> {
  if (process.env.NODE_ENV !== "development") return "";
  const { formatBelarusPlacesRagContextDevOnly } = await import("@/dev/rag/belarusPlacesRag");
  return formatBelarusPlacesRagContextDevOnly(query, limit, maxChars);
}

export async function POST(req: NextRequest) {
  if (!GROQ_API_KEY) {
    return new Response(
      JSON.stringify({ error: "GROQ_API_KEY is not configured" }),
      { status: 500, headers: { "Content-Type": "application/json" } }
    );
  }

  try {
    const { message, conversationHistory, context } = await req.json();

    // Строим системный промпт с контекстом группы и активностей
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

    const devRagContext = await formatDevRagContext(message, 5, 3500);
    if (devRagContext) {
      systemPrompt += `\n\nDevelopment-only verified Belarus places context:\n${devRagContext}`;
    }

    const groqRes = await fetch(GROQ_API_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${GROQ_API_KEY}`,
      },
      body: JSON.stringify({
        model: "llama-3.3-70b-versatile",
        messages: [
          { role: "system", content: systemPrompt },
          ...(conversationHistory || []),
          { role: "user", content: message },
        ],
        temperature: 0.8,
        max_tokens: 1000,
        stream: true,
      }),
    });

    if (!groqRes.ok) {
      throw new Error(`Groq API error: ${groqRes.statusText}`);
    }

    // Проксируем SSE поток напрямую клиенту
    return new Response(groqRes.body, {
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
