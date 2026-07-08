import { NextRequest, NextResponse } from "next/server";
import { createChatCompletion, isAiConfigured } from "@/lib/aiProvider";

export async function POST(req: NextRequest) {
  if (!isAiConfigured()) {
    return NextResponse.json({ error: "AI not configured" }, { status: 500 });
  }

  try {
    const { phrase, language } = await req.json();
    const userPhrase = String(phrase ?? "").trim().slice(0, 300);
    if (!userPhrase) {
      return NextResponse.json({ error: "No phrase" }, { status: 400 });
    }

    const lang = String(language ?? "ru").startsWith("en") ? "English" : "Russian";

    const res = await createChatCompletion({
      task: "classify",
      messages: [
        {
          role: "system",
          content: `Extract trip planning parameters from a user's natural-language request. Return ONLY JSON.
Fields (all optional, omit if not mentioned):
- tripType: "solo" or "friends"
- friendsCount: number (only if mentioned)
- departure: {city: string, country: string} (e.g. "из Минска")
- travelDates: {departureDate: "YYYY-MM-DD", returnDate: "YYYY-MM-DD"}
- tripGoal: one of "culture","castles","nature","gastro","active","family"
- budgetAmount: number (e.g. 3500)
- budgetCurrency: "BYN"|"USD"|"EUR"

Write response in ${lang}.
Return JSON: {"tripType":"solo","departure":{"city":"Минск","country":"Беларусь"},"travelDates":{"departureDate":"2026-08-01","returnDate":"2026-08-10"},"tripGoal":"castles","budgetAmount":3500,"budgetCurrency":"BYN"}`,
        },
        { role: "user", content: userPhrase },
      ],
      temperature: 0.1,
      max_tokens: 200,
    });

    if (!res.ok) return NextResponse.json({});

    const data = await res.json();
    const content = data.choices?.[0]?.message?.content ?? "";
    const match = content.match(/\{[\s\S]*\}/);
    if (!match) return NextResponse.json({});

    const parsed = JSON.parse(match[0]);
    return NextResponse.json(parsed);
  } catch (err) {
    console.error("quick-plan error:", err);
    return NextResponse.json({});
  }
}