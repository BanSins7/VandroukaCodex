import { NextRequest, NextResponse } from "next/server";

const GROQ_API_KEY = process.env.GROQ_API_KEY;
const GROQ_API_URL = "https://api.groq.com/openai/v1/chat/completions";

// Страны и регионы вне Беларуси — для быстрой проверки без AI
const NON_BELARUS_KEYWORDS = [
  "россия", "украина", "польша", "литва", "латвия", "эстония", "германия",
  "франция", "испания", "италия", "турция", "египет", "таиланд", "китай",
  "япония", "сша", "америка", "европа", "азия", "африка", "москва", "киев",
  "варшава", "вильнюс", "рига", "таллин", "берлин", "париж", "рим", "мадрид",
  "стамбул", "дубай", "бангкок", "токио", "нью-йорк", "лондон", "прага",
  "будапешт", "вена", "амстердам", "брюссель", "лиссабон", "барселона",
  "russia", "ukraine", "poland", "germany", "france", "spain", "italy",
  "turkey", "egypt", "thailand", "china", "japan", "usa", "america",
  "moscow", "kyiv", "warsaw", "vilnius", "riga", "tallinn", "berlin",
  "paris", "rome", "madrid", "istanbul", "dubai", "bangkok", "tokyo",
];

function mentionsNonBelarus(message: string): boolean {
  const lower = message.toLowerCase();
  return NON_BELARUS_KEYWORDS.some((kw) => lower.includes(kw));
}

export async function POST(req: NextRequest) {
  if (!GROQ_API_KEY) {
    return NextResponse.json({ isTravelRelated: true, wantsRoute: false });
  }

  try {
    const { message } = await req.json();

    // Быстрая проверка на маршруты вне Беларуси
    if (mentionsNonBelarus(message)) {
      return NextResponse.json({
        isTravelRelated: false,
        wantsRoute: false,
        reply: "Прости, братик, но я специализируюсь только на путешествиях по Беларуси 🇧🇾 Могу помочь спланировать маршрут по нашей стране — замки, природа, города. Куда хочешь поехать внутри Беларуси?",
      });
    }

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
            content: `Ты — классификатор запросов для приложения по планированию путешествий по Беларуси "Vandrouka".

ВАЖНО: Приложение работает ТОЛЬКО с маршрутами по Беларуси. Если пользователь упоминает другие страны или города за пределами Беларуси — это "outside_belarus".

Определи тип запроса и верни JSON:
- "type": "route" — пользователь хочет маршрут, план поездки, список мест для посещения (только по Беларуси)
- "type": "travel" — вопрос о путешествиях, советы, информация о местах Беларуси, но не запрос маршрута
- "type": "platform" — вопрос о возможностях платформы Vandrouka
- "type": "outside_belarus" — маршрут или поездка в другую страну или за пределы Беларуси
- "type": "other" — не связано с путешествиями

Примеры "route": "составь маршрут", "куда поехать", "покажи замки", "план на выходные", "хочу посетить", "природные места рядом с", "места для посещения", "что посмотреть в", "гастротур", "маршрут по городу", "интересные места в", "куда сходить в", "покажи природу рядом с", "топ мест", "места которые стоит посетить"
Примеры "travel": "что такое Мирский замок", "сколько стоит", "как добраться", "погода в Минске", "история", "расскажи о"
Примеры "outside_belarus": "маршрут в Москву", "поездка в Польшу", "тур по Европе"

ВАЖНО: Любой запрос о местах, достопримечательностях или природе рядом с белорусским городом — это "route", даже если не сказано "составь маршрут".

Отвечай ТОЛЬКО в формате JSON:
{"type": "route" | "travel" | "platform" | "outside_belarus" | "other", "reply": "если type=other, platform или outside_belarus — краткий ответ, иначе null"}`,
          },
          { role: "user", content: message },
        ],
        temperature: 0.1,
        max_tokens: 200,
      }),
    });

    if (!response.ok) return NextResponse.json({ isTravelRelated: true, wantsRoute: false });

    const data = await response.json();
    const content = data.choices[0]?.message?.content || "";
    const jsonMatch = content.match(/\{[\s\S]*\}/);
    if (!jsonMatch) return NextResponse.json({ isTravelRelated: true, wantsRoute: false });

    const result = JSON.parse(jsonMatch[0]);

    if (result.type === "outside_belarus") {
      return NextResponse.json({
        isTravelRelated: false,
        wantsRoute: false,
        reply: result.reply || "Прости, братик, но я специализируюсь только на путешествиях по Беларуси 🇧🇾 Могу помочь спланировать маршрут по нашей стране — замки, природа, города. Куда хочешь поехать внутри Беларуси?",
      });
    }

    return NextResponse.json({
      isTravelRelated: result.type !== "other",
      wantsRoute: result.type === "route",
      reply: result.reply || undefined,
    });
  } catch {
    return NextResponse.json({ isTravelRelated: true, wantsRoute: false });
  }
}
