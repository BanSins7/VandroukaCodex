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
      JSON.stringify({ error: "AI API key not configured" }),
      { status: 500, headers: { "Content-Type": "application/json" } }
    );
  }

  try {
    const { message, conversationHistory, context } = await req.json();
    const userMessage = String(message ?? "").trim();
    const surface = context?.surface === "dashboard" ? "dashboard" : "legacy-chat";

    const scope = await classifyAlesyaScope(userMessage, surface);
    if (!scope.allowed && scope.reply) {
      const refusal = scope.reply;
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
        tripId: context?.tripId,
        dashboardView: context?.view,
        memberCount: context?.group?.memberCount,
        startDate: context?.group?.startDate,
        endDate: context?.group?.endDate,
        destination: context?.currentRoute,
        places: context?.routePoints,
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
      context?.tripId as string | undefined
    );
    systemPrompt = ragResult.prompt;

    const aiRes = await createChatCompletion({
      task: "chat",
      messages: [
        { role: "system", content: systemPrompt },
        ...(conversationHistory || []),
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
    console.error("Chat error:", error);
    const acceptLang = req.headers.get("accept-language") ?? "";
    const fallbackMsg = acceptLang.startsWith("en")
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
