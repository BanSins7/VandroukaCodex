import { NextRequest, NextResponse } from "next/server";

const GROQ_API_KEY = process.env.GROQ_API_KEY;
const GROQ_API_URL = "https://api.groq.com/openai/v1/chat/completions";

export async function POST(req: NextRequest) {
  if (!GROQ_API_KEY) {
    return NextResponse.json({ name: "Новое путешествие", description: "" });
  }

  try {
    const { firstMessage } = await req.json();

    const response = await fetch(GROQ_API_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${GROQ_API_KEY}`,
      },
      body: JSON.stringify({
        model: "llama-3.3-70b-versatile",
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
      }),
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
