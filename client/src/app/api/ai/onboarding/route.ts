import { NextRequest } from "next/server";
import { createChatCompletion, isAiConfigured } from "@/lib/aiProvider";
import {
  buildAlesyaSystemPrompt,
  classifyAlesyaScope,
  formatSourcesFooter,
} from "@/lib/alesyaCore";
import { appendRagToSystemPromptWithMeta } from "@/lib/ragContext";

export async function POST(req: NextRequest) {
  if (!isAiConfigured()) {
    return new Response(
      JSON.stringify({ error: "OPENROUTER_API_KEY is not configured" }),
      { status: 500, headers: { "Content-Type": "application/json" } }
    );
  }

  try {
    const { message, conversationHistory, context } = await req.json();
    const userMessage = String(message ?? "").trim();

    const scope = await classifyAlesyaScope(userMessage, "onboarding");
    if (!scope.allowed && scope.reply) {
      const streamBody = `data: ${JSON.stringify({ choices: [{ delta: { content: scope.reply } }] })}\n\ndata: [DONE]\n\n`;
      return new Response(streamBody, {
        headers: { "Content-Type": "text/event-stream", "Cache-Control": "no-cache" },
      });
    }

    const contextParts: string[] = [];
    if (context) {
      if (context.step) contextParts.push(`Текущий шаг онбординга: ${context.step}`);
      if (context.tripType) {
        const typeLabel =
          context.tripType === "solo"
            ? "Соло-поездка"
            : context.tripType === "friends"
              ? "Поездка с друзьями"
              : context.tripType;
        contextParts.push(`Тип поездки: ${typeLabel}`);
      }
      if (context.friendsCount !== undefined) {
        contextParts.push(`Выбранных друзей: ${context.friendsCount}`);
      }
      if (context.friendNames?.length) {
        contextParts.push(`Имена друзей: ${context.friendNames.join(", ")}`);
      }
      if (context.budgetMode) {
        const modeLabel =
          context.budgetMode === "use-budget"
            ? "С бюджетом"
            : context.budgetMode === "no-limit"
              ? "Без ограничения бюджета"
              : context.budgetMode;
        contextParts.push(`Режим бюджета: ${modeLabel}`);
      }
      if (context.budgetAmount) {
        const currency = context.budgetCurrency || "BYN";
        const normalized =
          typeof context.budgetAmountEur === "number"
            ? ` (~${Math.round(context.budgetAmountEur)} EUR)`
            : "";
        contextParts.push(`Бюджет: ${context.budgetAmount} ${currency}${normalized}`);
      }
      if (context.budgetAllocation) {
        const a = context.budgetAllocation;
        contextParts.push(
          `Распределение бюджета — Транспорт: ${a.transport}%, Проживание: ${a.stay}%, Еда: ${a.food}%, Развлечения: ${a.fun}%`
        );
      }
      if (context.departureLabel || context.departureCity) {
        contextParts.push(`Отправление: ${context.departureLabel ?? context.departureCity}`);
      }
      if (context.dateRange || context.travelDates) {
        const dates = context.dateRange ?? context.travelDates;
        if (typeof dates === "string") {
          contextParts.push(`Даты: ${dates}`);
        } else if (dates?.departureDate) {
          contextParts.push(
            `Даты: ${dates.departureDate}${dates.returnDate ? ` — ${dates.returnDate}` : ""}`
          );
        }
      }
      if (context.selectedTripGoal) {
        contextParts.push(`Цель поездки: ${context.selectedTripGoal}`);
      }
      if (context.customTripGoal) {
        contextParts.push(`Своя цель: ${context.customTripGoal}`);
      }
      if (context.routeStopIds?.length) {
        contextParts.push(`Выбранные остановки (id): ${context.routeStopIds.join(", ")}`);
      }
      if (context.preferredTransport) {
        contextParts.push(`Предпочитаемый транспорт: ${context.preferredTransport}`);
      }
      if (context.language) {
        contextParts.push(`Язык: ${context.language}`);
      }
    }

    let systemPrompt = buildAlesyaSystemPrompt({
      surface: "onboarding",
      mode: "reply",
      trip: {
        onboardingStep: context?.step,
        tripGoal: context?.selectedTripGoal,
        departure: context?.departureLabel ?? context?.departureCity,
        budgetPlanned: context?.budgetAmount,
        budgetCurrency: context?.budgetCurrency,
      },
    });

    if (contextParts.length) {
      systemPrompt += `\n\nКонтекст пользователя:\n${contextParts.join("\n")}`;
    }

    const ragResult = await appendRagToSystemPromptWithMeta(systemPrompt, userMessage);
    systemPrompt = ragResult.prompt;

    const aiRes = await createChatCompletion({
      task: "chat",
      messages: [
        { role: "system", content: systemPrompt },
        ...(conversationHistory || []),
        { role: "user", content: userMessage },
      ],
      temperature: 0.7,
      max_tokens: 1000,
      stream: true,
    });

    if (!aiRes.ok) {
      throw new Error(`AI API error: ${aiRes.statusText}`);
    }

    const headers: Record<string, string> = {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache",
      "X-Accel-Buffering": "no",
    };

    if (!ragResult.webUsed || !ragResult.sources.length) {
      return new Response(aiRes.body, { headers });
    }

    const sourcesFooter = formatSourcesFooter(ragResult.sources);
    const encoder = new TextEncoder();
    const reader = aiRes.body!.getReader();

    const stream = new ReadableStream({
      async start(controller) {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          controller.enqueue(value);
        }
        const footerChunk = `data: ${JSON.stringify({
          choices: [{ delta: { content: sourcesFooter } }],
        })}\n\n`;
        controller.enqueue(encoder.encode(footerChunk));
        controller.enqueue(encoder.encode("data: [DONE]\n\n"));
        controller.close();
      },
    });

    return new Response(stream, { headers });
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
