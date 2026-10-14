import { NextRequest, NextResponse } from "next/server";
import { createChatCompletion, isAiConfigured } from "@/lib/aiProvider";
import {
  checkWidgetReadiness,
  detectAlesyaIntent,
  type AlesyaIntent,
  type AlesyaWidgetKind,
  widgetForIntent,
} from "@/lib/alesyaDialogue";
import type { GroupMessage, Trip } from "@/store/tripsStore";

const VALID_INTENTS: AlesyaIntent[] = [
  "greeting",
  "smalltalk",
  "summary",
  "hotels",
  "food",
  "budget",
  "route",
  "transport",
  "activities",
  "help",
  "unknown",
];

export async function POST(req: NextRequest) {
  try {
    const { message, trip, recentMessages } = (await req.json()) as {
      message?: string;
      trip?: Trip;
      recentMessages?: GroupMessage[];
    };

    const question = typeof message === "string" ? message.trim() : "";
    // Bound paid classifier requests without affecting normal short user prompts.
    if (question.length > 3000) {
      return NextResponse.json({ error: "Message too long", code: "AI_MESSAGE_TOO_LONG" }, { status: 400 });
    }
    if (!question) {
      return NextResponse.json({ intent: "unknown", widgetKind: null, ready: false });
    }

    const regexIntent = detectAlesyaIntent(question);
    const messages = recentMessages ?? [];
    const tripData = trip ?? ({} as Trip);

    if (regexIntent !== "unknown") {
      const readiness = checkWidgetReadiness(regexIntent, question, tripData, messages);
      return NextResponse.json({
        intent: regexIntent,
        widgetKind: widgetForIntent(regexIntent),
        ready: readiness.ready,
        clarifyingQuestion: readiness.clarifyingQuestion,
        source: "regex",
      });
    }

    if (!isAiConfigured()) {
      return NextResponse.json({
        intent: "unknown",
        widgetKind: null,
        ready: false,
        clarifyingQuestion: null,
        source: "fallback",
      });
    }

    const response = await createChatCompletion({
      task: "classify",
      messages: [
        {
          role: "system",
          content: `Классификатор намерений AI-гида Vandrouka (Алеся) в групповом чате поездки.
Верни JSON:
{"intent":"greeting|smalltalk|summary|hotels|food|budget|route|transport|activities|help|unknown","ready":true|false,"clarifyingQuestion":null|"вопрос"}

ready=true если достаточно данных из сообщения для виджета (отели, еда, маршрут и т.д.).
ready=false если нужно уточнить даты, город, бюджет или предпочтения.`,
        },
        {
          role: "user",
          content: `Сообщение: ${question}
Поездка: ${tripData.name ?? "без названия"}
Даты: ${tripData.startDate ?? "?"} — ${tripData.endDate ?? "?"}
Участников: ${tripData.members?.length ?? 1}
Маршрут: ${tripData.route?.destination ?? "не задан"}`,
        },
      ],
      temperature: 0.1,
      max_tokens: 200,
    });

    if (!response.ok) {
      return NextResponse.json({
        intent: "unknown",
        widgetKind: null,
        ready: false,
        source: "error",
      });
    }

    const data = await response.json();
    const content = data.choices?.[0]?.message?.content ?? "";
    const jsonMatch = content.match(/\{[\s\S]*\}/);
    if (!jsonMatch) {
      return NextResponse.json({ intent: "unknown", widgetKind: null, ready: false, source: "parse-error" });
    }

    const parsed = JSON.parse(jsonMatch[0]) as {
      intent?: string;
      ready?: boolean;
      clarifyingQuestion?: string | null;
    };

    const intent = VALID_INTENTS.includes(parsed.intent as AlesyaIntent)
      ? (parsed.intent as AlesyaIntent)
      : "unknown";
    const widgetKind: AlesyaWidgetKind | null = widgetForIntent(intent);

    const regexReadiness = checkWidgetReadiness(intent, question, tripData, messages);
    const ready = parsed.ready ?? regexReadiness.ready;

    return NextResponse.json({
      intent,
      widgetKind,
      ready,
      clarifyingQuestion: parsed.clarifyingQuestion ?? regexReadiness.clarifyingQuestion,
      source: "ai",
    });
  } catch {
    return NextResponse.json({ intent: "unknown", widgetKind: null, ready: false, source: "error" });
  }
}
