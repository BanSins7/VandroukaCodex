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

  const acceptLang = req.headers.get("accept-language") ?? "";
  const isEnglish = acceptLang.startsWith("en");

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
    const lang = (context?.language ?? "").toLowerCase();
    const t = (ru: string, en: string) => (lang.startsWith("en") ? en : ru);

    if (context) {
      if (context.step) contextParts.push(t(`Текущий шаг онбординга: ${context.step}`, `Current onboarding step: ${context.step}`));
      if (context.tripType) {
        const typeLabel = context.tripType === "solo"
          ? t("Соло-поездка", "Solo trip")
          : context.tripType === "friends"
            ? t("Поездка с друзьями", "Trip with friends")
            : context.tripType;
        contextParts.push(t(`Тип поездки: ${typeLabel}`, `Trip type: ${typeLabel}`));
      }
      if (context.friendsCount !== undefined) {
        contextParts.push(t(`Выбранных друзей: ${context.friendsCount}`, `Selected friends: ${context.friendsCount}`));
      }
      if (context.friendNames?.length) {
        contextParts.push(t(`Имена друзей: ${context.friendNames.join(", ")}`, `Friend names: ${context.friendNames.join(", ")}`));
      }
      if (context.budgetMode) {
        const modeLabel = context.budgetMode === "use-budget"
          ? t("С бюджетом", "With budget")
          : context.budgetMode === "no-limit"
            ? t("Без ограничения бюджета", "No budget limit")
            : context.budgetMode;
        contextParts.push(t(`Режим бюджета: ${modeLabel}`, `Budget mode: ${modeLabel}`));
      }
      if (context.budgetAmount) {
        const currency = context.budgetCurrency || "BYN";
        const normalized =
          typeof context.budgetAmountEur === "number"
            ? ` (~${Math.round(context.budgetAmountEur)} EUR)`
            : "";
        contextParts.push(t(`Бюджет: ${context.budgetAmount} ${currency}${normalized}`, `Budget: ${context.budgetAmount} ${currency}${normalized}`));
      }
      if (context.budgetAllocation) {
        const a = context.budgetAllocation;
        contextParts.push(t(
          `Распределение бюджета — Транспорт: ${a.transport}%, Проживание: ${a.stay}%, Еда: ${a.food}%, Развлечения: ${a.fun}%`,
          `Budget allocation — Transport: ${a.transport}%, Stay: ${a.stay}%, Food: ${a.food}%, Entertainment: ${a.fun}%`
        ));
      }
      if (context.departureLabel || context.departureCity) {
        contextParts.push(t(`Отправление: ${context.departureLabel ?? context.departureCity}`, `Departure: ${context.departureLabel ?? context.departureCity}`));
      }
      if (context.dateRange || context.travelDates) {
        const dates = context.dateRange ?? context.travelDates;
        if (typeof dates === "string") {
          contextParts.push(t(`Даты: ${dates}`, `Dates: ${dates}`));
        } else if (dates?.departureDate) {
          contextParts.push(t(
            `Даты: ${dates.departureDate}${dates.returnDate ? ` — ${dates.returnDate}` : ""}`,
            `Dates: ${dates.departureDate}${dates.returnDate ? ` — ${dates.returnDate}` : ""}`
          ));
        }
      }
      if (context.selectedTripGoal) {
        contextParts.push(t(`Цель поездки: ${context.selectedTripGoal}`, `Trip goal: ${context.selectedTripGoal}`));
      }
      if (context.customTripGoal) {
        contextParts.push(t(`Своя цель: ${context.customTripGoal}`, `Custom goal: ${context.customTripGoal}`));
      }
      if (context.routeStopIds?.length) {
        contextParts.push(t(`Выбранные остановки (id): ${context.routeStopIds.join(", ")}`, `Selected stops (ids): ${context.routeStopIds.join(", ")}`));
      }
      if (context.preferredTransport) {
        contextParts.push(t(`Предпочитаемый транспорт: ${context.preferredTransport}`, `Preferred transport: ${context.preferredTransport}`));
      }
      if (context.language) {
        contextParts.push(`Language: ${context.language}`);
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
    const fallbackMsg = isEnglish
      ? "Sorry, the service is temporarily unavailable. Please try again."
      : "Извините, сервис временно недоступен. Попробуйте ещё раз.";
    return new Response(
      `data: ${JSON.stringify({ choices: [{ delta: { content: fallbackMsg } }] })}\n\ndata: [DONE]\n\n`,
      {
        headers: {
          "Content-Type": "text/event-stream",
          "Cache-Control": "no-cache",
        },
      }
    );
  }
}
