import { NextRequest } from "next/server";
import { createChatCompletion, isAiConfigured } from "@/lib/aiProvider";
import {
  buildAlesyaSystemPrompt,
  classifyAlesyaScope,
  formatSourcesFooter,
  type AlesyaTripContext,
} from "@/lib/alesyaCore";
import { detectAlesyaLanguage } from "@/lib/alesyaLocalization";
import { appendRagToSystemPromptWithMeta } from "@/lib/ragContext";

function isKnownTravelIntent(message: string): boolean {
  return /покушать|поесть|кафе|ресторан|еда|питан|диет|аллерг|без\s+глютен|без\s+лактоз|food|diet|diets|dietary|allerg|vegan|vegetarian|hotel|hostel|отел|гостиниц|хостел|маршрут|route|stop|stops|мест|локаци|замок|дворец|музей|budget|бюджет|transport|транспорт|поезд|автобус|самолет|самолёт|flight/i.test(message);
}

export async function POST(req: NextRequest) {
  if (!isAiConfigured()) {
    return Response.json({ error: "AI API key not configured" }, { status: 500 });
  }

  try {
    const { message, aiContext } = await req.json();
    const userMessage = String(message ?? "").trim();
    if (!userMessage) {
      return Response.json({ error: "Empty message" }, { status: 400 });
    }

    const scope = await classifyAlesyaScope(userMessage, "group-chat");
    if (!isKnownTravelIntent(userMessage) && !scope.allowed && scope.reply) {
      return Response.json({
        reply: scope.reply,
        webUsed: false,
        sources: [],
        scopeBlocked: true,
      });
    }

    const mode =
      aiContext?.mode === "clarify"
        ? "clarify"
        : aiContext?.mode === "summary"
          ? "summary"
          : "reply";

    const trip: AlesyaTripContext = {
      tripId: aiContext?.tripId,
      tripName: aiContext?.tripName,
      memberCount: aiContext?.memberCount,
      memberNames: aiContext?.memberNames,
      startDate: aiContext?.startDate,
      endDate: aiContext?.endDate,
      destination: aiContext?.destination,
      departure: aiContext?.departure,
      tripGoal: aiContext?.tripGoal,
      budgetPlanned: aiContext?.budgetPlanned,
      budgetCurrency: aiContext?.budgetCurrency,
      places: aiContext?.places,
      tripBrief: aiContext?.tripBrief,
      recentThread: aiContext?.recentThread,
      clarifyingHint: aiContext?.clarifyingHint,
      sectionTitle: aiContext?.sectionTitle,
      locale: aiContext?.locale,
      outputLanguage: detectAlesyaLanguage(userMessage, aiContext?.locale),
      budgetGuard: aiContext?.budgetGuard,
    };

    let systemPrompt = buildAlesyaSystemPrompt({
      surface: "group-chat",
      mode,
      trip,
      userMessage,
    });

    if (aiContext?.catalogFoodBrief) {
      systemPrompt += `\n\n--- Рестораны из каталога Vandrouka (называй ТОЛЬКО их, не придумывай другие) ---\n${aiContext.catalogFoodBrief}`;
    }

    const ragResult = await appendRagToSystemPromptWithMeta(
      systemPrompt,
      userMessage,
      aiContext?.tripId as string | undefined
    );
    systemPrompt = ragResult.prompt;

    const aiRes = await createChatCompletion({
      task: "chat",
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user", content: userMessage },
      ],
      temperature: 0.7,
      max_tokens: 1500,
      stream: false,
    });

    if (!aiRes.ok) {
      const errText = await aiRes.text();
      console.error("[group-chat AI] provider error:", errText);
      return Response.json({ error: "AI service error" }, { status: 502 });
    }

    const data = await aiRes.json();
    let reply = data.choices?.[0]?.message?.content ?? "Не удалось получить ответ.";

    if (ragResult.webUsed && ragResult.sources.length) {
      reply += formatSourcesFooter(ragResult.sources);
    }

    return Response.json({
      reply,
      webUsed: ragResult.webUsed,
      sources: ragResult.sources,
      ragSkipped: ragResult.ragSkipped,
    });
  } catch (err) {
    console.error("[group-chat AI] error:", err);
    return Response.json({ error: "Internal error" }, { status: 500 });
  }
}
