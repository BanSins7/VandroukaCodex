import { NextRequest, NextResponse } from "next/server";
import { createChatCompletion, isAiConfigured } from "@/lib/aiProvider";

export async function POST(req: NextRequest) {
  if (!isAiConfigured()) {
    return NextResponse.json({ name: "Новое путешествие", description: "" });
  }

  try {
    const { firstMessage } = await req.json();

    const response = await createChatCompletion({
      task: "classify",
      messages: [
        {
          role: "system",
          content: `Придумай короткое название (3-5 слов) и одно предложение описания для путешествия по Беларуси.
Отвечай ТОЛЬКО в формате JSON: {"name": "Название поездки", "description": "Одно предложение"}`,
        },
        { role: "user", content: firstMessage },
      ],
      temperature: 0.7,
      max_tokens: 100,
    });

    if (!response.ok) {
      return NextResponse.json({ name: "Новое путешествие", description: "" });
    }

    const data = await response.json();
    const content = data.choices[0]?.message?.content || "";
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
