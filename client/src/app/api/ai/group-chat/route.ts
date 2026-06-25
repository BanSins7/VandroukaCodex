import { NextRequest } from "next/server";

const GROQ_API_KEY = process.env.GROQ_API_KEY;
const GROQ_API_URL = "https://api.groq.com/openai/v1/chat/completions";

export async function POST(req: NextRequest) {
  if (!GROQ_API_KEY) {
    return Response.json({ error: "GROQ_API_KEY not configured" }, { status: 500 });
  }

  try {
    const { message, aiContext } = await req.json();

    let systemPrompt = `Ты — Алеся, AI-гид Vandrouka. Ты дружелюбный AI-гид по Беларуси от платформы Vandrouka.
Когда тебя спрашивают как тебя зовут или кто ты — отвечай, что тебя зовут Алеся.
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
