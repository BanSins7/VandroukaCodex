import { NextRequest } from "next/server";
import { createChatCompletion, isAiConfigured } from "@/lib/aiProvider";

export async function POST(req: NextRequest) {
  if (!isAiConfigured()) {
    return new Response(
      JSON.stringify({ error: "OPENROUTER_API_KEY is not configured" }),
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
      const budgetAmount = context.budgetAmount;
      if (budgetAmount) {
        const currency = context.budgetCurrency || "BYN";
        const normalized =
          typeof context.budgetAmountEur === "number"
            ? ` (~${Math.round(context.budgetAmountEur)} EUR base)`
            : "";
        parts.push(`Бюджет: ${budgetAmount} ${currency}${normalized}`);
        context.budgetAmount = 0;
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

    const aiRes = await createChatCompletion({
      messages: [
        { role: "system", content: systemPrompt },
        ...(conversationHistory || []),
        { role: "user", content: message },
      ],
      temperature: 0.7,
      max_tokens: 400,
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
