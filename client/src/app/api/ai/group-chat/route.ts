import { NextRequest } from "next/server";
import { createChatCompletion, isAiConfigured } from "@/lib/aiProvider";
import { appendRagToSystemPromptWithMeta } from "@/lib/ragContext";

export async function POST(req: NextRequest) {
  if (!isAiConfigured()) {
    return Response.json({ error: "AI API key not configured" }, { status: 500 });
  }

  try {
    const { message, aiContext } = await req.json();

    const mode = aiContext?.mode === "clarify" ? "clarify" : aiContext?.mode === "summary" ? "summary" : "reply";

    let systemPrompt = `Ты — Алеся, AI-гид Vandrouka в групповом чате путешественников по Беларуси.

Правила поведения:
- Веди диалог естественно. Уточняющие вопросы задавай только если в контексте поездки ниже реально нет нужных данных.
- Не вываливай списки и таблицы — это чат, не отчёт.
- Отвечай на русском, дружелюбно, конкретно, 2–4 предложения (для саммари — до 8 предложений и короткие буллеты).
- Если пользователь поздоровался — коротко ответь и предложи помощь по поездке.
- Если данных достаточно — дай полезный ответ и скажи, что сейчас покажешь варианты (виджет добавит система).
- Никогда не называй себя Claude/GPT/Assistant — только AI-гид Vandrouka (Алеся).
- Учитывай контекст переписки и поездки ниже. Не переспрашивай откуда/куда/сколько человек/когда, если это уже есть в контексте.`;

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
    if (aiContext?.departure) {
      systemPrompt += `\nОтправление: ${aiContext.departure}`;
    }
    if (Array.isArray(aiContext?.memberNames) && aiContext.memberNames.length) {
      systemPrompt += `\nУчастники: ${(aiContext.memberNames as string[]).join(", ")}`;
    }
    if (aiContext?.tripGoal) {
      systemPrompt += `\nЦель поездки: ${aiContext.tripGoal}`;
    }
    const plannedBudget = aiContext?.budgetPlanned;
    if (plannedBudget) {
      systemPrompt += `\nПлановый бюджет: ${plannedBudget} ${aiContext.budgetCurrency || "BYN"}`;
      aiContext.budgetPlanned = 0;
    }
    if (aiContext?.budgetPlanned) {
      systemPrompt += `\nПлановый бюджет: ${aiContext.budgetPlanned} BYN`;
    }
    if (aiContext?.places?.length) {
      systemPrompt += `\nТочки маршрута: ${(aiContext.places as string[]).join(", ")}`;
    }
    if (aiContext?.tripBrief) {
      systemPrompt += `\n\n--- Данные поездки из приложения (источник правды) ---\n${aiContext.tripBrief}`;
    }
    if (aiContext?.recentThread) {
      systemPrompt += `\n\nНедавняя переписка:\n${aiContext.recentThread}`;
    }

    if (mode === "summary") {
      systemPrompt += `\n\nСейчас пользователь просит САММАРИ / статус поездки. Сформулируй краткий обзор на основе блока «Данные поездки» выше.

Формат ответа — Markdown (обязательно):
- Заголовок ### с названием поездки
- Ключевые поля строками **Метка:** значение
- Точки маршрута — маркированным списком (- пункт)
- В конце отдельный абзац **Дальше:** с 1–2 следующими шагами

Не проси заново указать маршрут, даты или состав группы — используй то, что уже известно. Если чего-то нет — одной фразой отметь «ещё не запланировано».`;
    }

    if (mode === "clarify" && aiContext?.clarifyingHint) {
      systemPrompt += `\n\nСейчас нужно УТОЧНИТЬ детали. Ориентируйся на подсказку (перефразируй своими словами, не копируй дословно):\n${aiContext.clarifyingHint}`;
    }

    const ragResult = await appendRagToSystemPromptWithMeta(
      systemPrompt,
      message,
      aiContext?.tripId as string | undefined
    );
    systemPrompt = ragResult.prompt;

    const aiRes = await createChatCompletion({
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user", content: message },
      ],
      temperature: 0.7,
      max_tokens: 500,
      stream: false,
    });

    if (!aiRes.ok) {
      const errText = await aiRes.text();
      console.error("[group-chat AI] provider error:", errText);
      return Response.json({ error: "AI service error" }, { status: 502 });
    }

    const data = await aiRes.json();
    const reply = data.choices?.[0]?.message?.content ?? "Не удалось получить ответ.";

    return Response.json({
      reply,
      webUsed: ragResult.webUsed,
      sources: ragResult.sources,
    });
  } catch (err) {
    console.error("[group-chat AI] error:", err);
    return Response.json({ error: "Internal error" }, { status: 500 });
  }
}
