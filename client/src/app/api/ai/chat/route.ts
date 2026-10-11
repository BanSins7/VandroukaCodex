import { NextRequest } from "next/server";
import { createChatCompletion, isAiConfigured } from "@/lib/aiProvider";
import {
  buildAlesyaSystemPrompt,
  classifyAlesyaScope,
} from "@/lib/alesyaCore";
import { appendRagToSystemPromptWithMeta } from "@/lib/ragContext";
import { buildAnnualEventKnowledgeForAlesya, needsAnnualEventKnowledge } from "@/lib/eventKnowledge";
import { readAlesyaPublishedEvents } from "@/lib/alesyaCmsEventContext";
import { safeAlesyaConversationHistory } from "@/lib/alesyaConversationHistory";
import { browserAccessToken, requireTripReadAccess } from "@/lib/alesyaTripAccess";
import {
  detectAlesyaLanguage,
  localizedAlesyaUnavailable,
  localizedAlesyaScopeReply,
} from "@/lib/alesyaLocalization";

export async function POST(req: NextRequest) {
  const interfaceLocale = req.cookies.get("vandrouka.language")?.value ?? req.headers.get("accept-language") ?? "ru";
  if (!isAiConfigured()) {
    return new Response(
      JSON.stringify({ error: localizedAlesyaUnavailable(detectAlesyaLanguage("", interfaceLocale)) }),
      { status: 500, headers: { "Content-Type": "application/json" } }
    );
  }

  try {
    const { message, conversationHistory, context } = await req.json();
    const userMessage = typeof message === "string" ? message.trim() : "";
    const outputLanguage = detectAlesyaLanguage(userMessage, typeof context?.locale === "string" ? context.locale : typeof context?.language === "string" ? context.language : interfaceLocale);
    if (!userMessage || userMessage.length > 3000) {
      return Response.json({ error: {ru:"Некорректное сообщение",be:"Некарэктнае паведамленне",en:"Invalid message",zh:"消息无效"}[outputLanguage], code: "INVALID_CHAT_MESSAGE" }, { status: 400 });
    }
    const surface = context?.surface === "dashboard" ? "dashboard" : "legacy-chat";
    const tripId = typeof context?.tripId === "string" && context.tripId.trim()
      ? context.tripId.trim() : undefined;
    if (tripId) {
      const denied = await requireTripReadAccess(req, tripId);
      if (denied) return denied;
    }

    const scope = await classifyAlesyaScope(userMessage, surface);
    if (!scope.allowed && scope.reply) {
      const refusal = scope.type === "off-topic" || scope.type === "outside-belarus"
        ? localizedAlesyaScopeReply(scope.type, outputLanguage) : scope.reply;
      const streamBody = `data: ${JSON.stringify({ choices: [{ delta: { content: refusal } }] })}\n\ndata: [DONE]\n\n`;
      return new Response(streamBody, {
        headers: {
          "Content-Type": "text/event-stream",
          "Cache-Control": "no-cache",
          "X-Alesya-Scope-Blocked": "1",
        },
      });
    }

    let systemPrompt = buildAlesyaSystemPrompt({
      surface,
      mode: "reply",
      trip: {
        tripId,
        dashboardView: context?.view,
        memberCount: context?.group?.memberCount,
        startDate: context?.group?.startDate,
        endDate: context?.group?.endDate,
        destination: context?.currentRoute,
        places: context?.routePoints,
        locale: typeof context?.locale === "string" ? context.locale : typeof context?.language === "string" ? context.language : interfaceLocale,
        outputLanguage,
      },
    });

    if (context?.group) {
      const g = context.group;
      systemPrompt += `\nОписание группы: ${g.description || "не указано"}`;
    }
    if (context?.activities?.length) {
      systemPrompt += `\nАктивности: ${context.activities.join(", ")}`;
    }

    const ragResult = await appendRagToSystemPromptWithMeta(
      systemPrompt,
      userMessage,
      tripId,
      { accessToken: browserAccessToken(req) }
    );
    systemPrompt = ragResult.prompt;
    const publishedEvents = await readAlesyaPublishedEvents();
    if (needsAnnualEventKnowledge(userMessage, publishedEvents)) {
      systemPrompt += `\n\n--- Ежегодные мероприятия BELTRIP ---\n${buildAnnualEventKnowledgeForAlesya(userMessage, {
        events: publishedEvents,
        startDate: typeof context?.group?.startDate === "string" ? context.group.startDate : undefined,
        endDate: typeof context?.group?.endDate === "string" ? context.group.endDate : undefined,
      })}`;
    }

    const aiRes = await createChatCompletion({
      task: "chat",
      messages: [
        { role: "system", content: systemPrompt },
        ...safeAlesyaConversationHistory(conversationHistory),
        { role: "user", content: userMessage },
      ],
      temperature: 0.8,
      max_tokens: 2000,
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
    if (ragResult.webUsed) headers["X-Alesya-Web-Used"] = "1";
    if (ragResult.sources.length) {
      headers["X-Alesya-Sources"] = encodeURIComponent(JSON.stringify(ragResult.sources));
    }

    return new Response(aiRes.body, { headers });
  } catch (error) {
    console.error("Chat error:", error);
    const fallbackMsg = localizedAlesyaUnavailable(
      detectAlesyaLanguage("", interfaceLocale),
    );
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
