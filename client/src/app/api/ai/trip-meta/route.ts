import { NextRequest, NextResponse } from "next/server";
import {
  isOpenRouterConfigured,
  readOpenRouterText,
  requestOpenRouter,
} from "@/lib/server/openrouter";

export async function POST(req: NextRequest) {
  if (!isOpenRouterConfigured()) {
    return NextResponse.json({ name: "Новое путешествие", description: "" });
  }

  try {
    const { firstMessage } = await req.json();

    const response = await requestOpenRouter({
      messages: [
          {
            role: "system",
            content: `Придумай короткое название (3-5 слов) и одно предложение описания для путешествия по Беларуси.
Отвечай ТОЛЬКО в формате JSON: {"name": "Название поездки", "description": "Одно предложение"}`,
          },
          { role: "user", content: firstMessage },
      ],
      temperature: 0.5,
      maxCompletionTokens: 120,
      responseFormat: { type: "json_object" },
    });

    if (!response.ok) {
      return NextResponse.json({ name: "Новое путешествие", description: "" });
    }

    const content = await readOpenRouterText(response);
    const jsonMatch = content.match(/\{[\s\S]*\}/);
    if (!jsonMatch) {
      return NextResponse.json({ name: "Новое путешествие", description: "" });
    }

    const result = JSON.parse(jsonMatch[0]);
    return NextResponse.json({
      name: result.name || "Новое путешествие",
      description: result.description || "",
    });
  } catch {
    return NextResponse.json({ name: "Новое путешествие", description: "" });
  }
}
