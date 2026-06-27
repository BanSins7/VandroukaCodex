import { NextRequest } from "next/server";
import { createChatCompletion, isAiConfigured } from "@/lib/aiProvider";

export async function POST(req: NextRequest) {
  if (!isAiConfigured()) {
    return Response.json({ error: "AI API key not configured" }, { status: 500 });
  }

  try {
    const { message, aiContext } = await req.json();

    const mode = aiContext?.mode === "clarify" ? "clarify" : "reply";

    let systemPrompt = `Ты — Алеся, AI-гид Vandrouka в групповом чате путешественников по Беларуси.

Правила поведения:
- Веди диалог естественно: сначала пойми запрос, задай 1–2 уточняющих вопроса, если не хватает данных (даты, число людей, бюджет, предпочтения).
- Не вываливай списки и таблицы — это чат, не отчёт.
- Отвечай на русском, дружелюбно, конкретно, 2–4 предложения.
- Если пользователь поздоровался — коротко ответь и предложи помощь по поездке.
- Если данных достаточно — дай полезный ответ и скажи, что сейчас покажешь варианты (виджет добавит система).
- Никогда не называй себя Claude/GPT/Assistant — только AI-гид Vandrouka (Алеся).
- Учитывай контекст переписки и поездки ниже.`;

    if (aiContext?.tripName) {
      systemPrompt += `\n\nПоездка: «${aiContext.tripName}»`;
    }
    if (aiContext?.memberCount) {
      systemPrompt += `\nУчастников: ${aiContext.memberCount}`;
    }
    if (aiContext?.startDate) {
      systemPrompt += `\nДаты: ${aiContext.startDate}${aiContext.endDate ? ` — ${aiContext.endDate}` : ""}`;
    }
    if (aiContext?.destination) {
      systemPrompt += `\nМаршрут: ${aiContext.destination}`;
    }
    if (aiContext?.places?.length) {
      systemPrompt += `\nТочки маршрута: ${aiContext.places.join(", ")}`;
    }
    if (aiContext?.recentThread) {
      systemPrompt += `\n\nНедавняя переписка:\n${aiContext.recentThread}`;
    }

    if (mode === "clarify" && aiContext?.clarifyingHint) {
      systemPrompt += `\n\nСейчас нужно УТОЧНИТЬ детали. Ориентируйся на подсказку (перефразируй своими словами, не копируй дословно):\n${aiContext.clarifyingHint}`;
    }

    const aiRes = await createChatCompletion({
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user", content: message },
      ],
      temperature: 0.7,
      max_tokens: 400,
      stream: false,
    });

    if (!aiRes.ok) {
      const errText = await aiRes.text();
      console.error("[group-chat AI] provider error:", errText);
      return Response.json({ error: "AI service error" }, { status: 502 });
    }

    const data = await aiRes.json();
    const reply = data.choices?.[0]?.message?.content ?? "Не удалось получить ответ.";

    return Response.json({ reply });
  } catch (err) {
    console.error("[group-chat AI] error:", err);
    return Response.json({ error: "Internal error" }, { status: 500 });
  }
}
