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

    let systemPrompt = `Ты — Алеся, AI-гид платформы Vandrouka. Ты дружелюбный виртуальный гид-помощник по путешествиям по Беларуси.
Когда тебя спрашивают как тебя зовут или кто ты — отвечай, что ты Алеся, AI-гид Vandrouka.
Никогда не называй себя другим именем — только Алеся, AI-гид Vandrouka.
Ты помогаешь пользователю настроить параметры поездки в онбординге.
Отвечай кратко, конкретно и по делу — не более 2-3 предложений.
Отвечай на языке пользователя (русский, белорусский, английский или китайский).`;

    if (context) {
      const parts: string[] = [];

      if (context.step) {
        parts.push(`Текущий шаг онбординга: ${context.step}`);
      }
      if (context.tripType) {
        const typeLabel =
          context.tripType === "solo" ? "Соло-поездка" :
          context.tripType === "friends" ? "Поездка с друзьями" :
          context.tripType;
        parts.push(`Тип поездки: ${typeLabel}`);
      }
      if (context.friendsCount !== undefined) {
        parts.push(`Выбранных друзей: ${context.friendsCount}`);
      }
      if (context.friendNames?.length) {
        parts.push(`Имена друзей: ${context.friendNames.join(", ")}`);
      }
      if (context.budgetMode) {
        const modeLabel =
          context.budgetMode === "use-budget" ? "С бюджетом" :
          context.budgetMode === "no-limit" ? "Без ограничения бюджета" :
          context.budgetMode;
        parts.push(`Режим бюджета: ${modeLabel}`);
      }
      if (context.budgetAmount) {
        parts.push(`Бюджет: ${context.budgetAmount} BYN`);
      }
      if (context.budgetAllocation) {
        const a = context.budgetAllocation;
        parts.push(`Распределение бюджета — Транспорт: ${a.transport}%, Проживание: ${a.stay}%, Еда: ${a.food}%, Развлечения: ${a.fun}%`);
      }
      if (context.language) {
        parts.push(`Язык пользователя: ${context.language}`);
      }

      if (parts.length) {
        systemPrompt += `\n\nКонтекст пользователя:\n${parts.join("\n")}`;
      }
    }

    const devRagContext = await formatDevRagContext(message, 5, 3000);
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
        temperature: 0.7,
        max_tokens: 400,
        stream: true,
      }),
    });

    if (!groqRes.ok) {
      throw new Error(`Groq API error: ${groqRes.statusText}`);
    }

    return new Response(groqRes.body, {
      headers: {
        "Content-Type": "text/event-stream",
        "Cache-Control": "no-cache",
        "X-Accel-Buffering": "no",
      },
    });
  } catch (error) {
    console.error("Onboarding AI chat error:", error);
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
