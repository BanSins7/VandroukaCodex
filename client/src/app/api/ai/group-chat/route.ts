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
    return Response.json({ error: "GROQ_API_KEY not configured" }, { status: 500 });
  }

  try {
    const { message, aiContext } = await req.json();

    let systemPrompt = `Ты — AI-гид Vandrouka. Ты дружелюбный AI-гид по Беларуси от платформы Vandrouka.
Когда тебя спрашивают как тебя зовут или кто ты — отвечай, что ты AI-гид Vandrouka.
Никогда не называй себя другим именем. Помогаешь планировать путешествия по Беларуси.
Отвечай на русском языке. Будь конкретным, кратким и полезным.
Ты отвечаешь в групповом чате путешественников — не нужно длинных вводных фраз.`;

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

    const devRagContext = await formatDevRagContext(
      [message, ...(aiContext?.places ?? [])].join(" "),
      5,
      3000
    );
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
          { role: "user", content: message },
        ],
        temperature: 0.75,
        max_tokens: 500,
        stream: false,
      }),
    });

    if (!groqRes.ok) {
      const errText = await groqRes.text();
      console.error("[group-chat AI] Groq error:", errText);
      return Response.json({ error: "AI service error" }, { status: 502 });
    }

    const data = await groqRes.json();
    const reply = data.choices?.[0]?.message?.content ?? "Не удалось получить ответ.";

    return Response.json({ reply });
  } catch (err) {
    console.error("[group-chat AI] error:", err);
    return Response.json({ error: "Internal error" }, { status: 500 });
  }
}
