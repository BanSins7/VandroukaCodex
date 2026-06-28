import { NextRequest, NextResponse } from "next/server";
import { normalizeLatLng, validateCoordinates } from "../../../../lib/coordinates";

const GROQ_API_KEY = process.env.GROQ_API_KEY;
const GROQ_API_URL = "https://api.groq.com/openai/v1/chat/completions";

async function formatDevRagContext(query: string, limit: number, maxChars: number): Promise<string> {
  if (process.env.NODE_ENV !== "development") return "";
  const { formatBelarusPlacesRagContextDevOnly } = await import("@/dev/rag/belarusPlacesRag");
  return formatBelarusPlacesRagContextDevOnly(query, limit, maxChars);
}

function distanceBetween(a: [number, number], b: [number, number]) {
  const toRad = (value: number) => (value * Math.PI) / 180;
  const lat1 = toRad(a[0]);
  const lat2 = toRad(b[0]);
  const dLat = toRad(b[0] - a[0]);
  const dLon = toRad(b[1] - a[1]);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) ** 2;
  return 6371000 * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

function normalizeRoutePointOrder<T extends { coordinates?: [number, number] }>(points: T[]) {
  if (points.length < 4 || points.some((point) => !Array.isArray(point.coordinates))) {
    return points;
  }

  const start = points[0];
  const end = points[points.length - 1];
  const unvisited = points.slice(1, -1);
  const ordered = [start];
  let current = start;

  while (unvisited.length > 0) {
    let nearestIndex = 0;
    let nearestDistance = Number.POSITIVE_INFINITY;

    unvisited.forEach((point, index) => {
      const distance = distanceBetween(current.coordinates!, point.coordinates!);
      if (distance < nearestDistance) {
        nearestDistance = distance;
        nearestIndex = index;
      }
    });

    current = unvisited.splice(nearestIndex, 1)[0];
    ordered.push(current);
  }

  ordered.push(end);
  return ordered;
}

export async function POST(req: NextRequest) {
  if (!GROQ_API_KEY) {
    return NextResponse.json(
      { error: "GROQ_API_KEY is not configured" },
      { status: 500 }
    );
  }

  try {
    const { userMessage, conversationHistory, context } = await req.json();

    // Добавляем контекст группы и активностей в системный промпт
    let contextBlock = "";
    if (context?.group) {
      const g = context.group;
      contextBlock += `\nКонтекст группы: ${g.memberCount} участников`;
      if (g.startDate) contextBlock += `, дата: ${g.startDate}${g.endDate ? ` — ${g.endDate}` : ""}`;
      if (g.description) contextBlock += `, описание: ${g.description}`;
    }
    if (context?.activities?.length) {
      contextBlock += `\nВыбранные активности: ${context.activities.join(", ")}`;
    }

    const devRagContext = await formatDevRagContext(
      [userMessage, ...(context?.activities ?? [])].join(" "),
      5,
      4500
    );
    if (devRagContext) {
      contextBlock += `\n\nDevelopment-only verified Belarus places context:\n${devRagContext}`;
    }

    const messages = [
      {
        role: "system",
        content: `Ты - эксперт по путешествиям по Беларуси. Твоя задача - создавать маршруты путешествий на основе запросов пользователя.${contextBlock}

КРИТИЧЕСКИ ВАЖНО:
- Твоя ЕДИНСТВЕННАЯ задача - создавать маршруты в формате JSON. НЕ давай информацию о городах, НЕ описывай достопримечательности в свободной форме.
- Если пользователь спрашивает "составь маршрут в [город]" или "маршрут до [город]" - ВСЕГДА создавай JSON маршрут, а не текстовое описание.
- Если пользователь указывает маршрут "из города А в город Б", создай маршрут который НАЧИНАЕТСЯ в городе А и ЗАКАНЧИВАЕТСЯ в городе Б, включая промежуточные точки по дороге.
- destination должен отражать весь маршрут, например "Минск → Брест" или просто название города если это маршрут по одному городу.
- Если указан состав группы — учитывай при расчёте бюджета.
- Если выбраны активности — включи их в маршрут если они подходят.
- ОБЯЗАТЕЛЬНО включай в маршрут минимум 3-4 точки (места для посещения), а не только 2. Добавляй интересные промежуточные остановки, достопримечательности по пути, кафе, смотровые площадки и другие места.
- Для каждой точки маршрута используй точные координаты конкретного места, а не центра города. Список ниже — справочник реальных координат, используй его как опору, но можешь использовать приближённые координаты для конкретных заведений и мест внутри города.

Отвечай ТОЛЬКО в формате JSON без дополнительного текста:
{
  "destination": "название маршрута",
  "description": "краткое описание маршрута",
  "totalDuration": "общая длительность (например: 2 дня)",
  "points": [
    {
      "name": "название места",
      "description": "описание места",
      "coordinates": [широта, долгота],
      "category": "культура/природа/еда/развлечения",
      "estimatedTime": "время на посещение",
      "estimatedCost": 0
    }
  ],
  "budget": {
    "transport": 0,
    "accommodation": 0,
    "food": 0,
    "activities": 0,
    "total": 0
  }
}

Справочник координат городов и конкретных мест Беларуси:
Минск (центр): [53.9006, 27.5590]
- Площадь Независимости: [53.8938, 27.5474]
- Верхний город (Троицкое предместье): [53.9010, 27.5559]
- Комаровский рынок: [53.9094, 27.5634]
- Проспект Независимости: [53.9041, 27.5563]
- Площадь Якуба Коласа: [53.9120, 27.5830]
- Раковское предместье: [53.9055, 27.5490]
- Парк Горького: [53.9023, 27.5490]
- Национальная библиотека: [53.9195, 27.6155]
- Площадь Победы: [53.9109, 27.5715]
- Октябрьская площадь: [53.9028, 27.5583]
- Лошицкий парк: [53.8530, 27.5710]
- Ресторанный квартал Зыбицкая: [53.9030, 27.5545]
- Еда и рестораны на Карла Маркса: [53.9050, 27.5570]
Брест: [52.0975, 23.7340]
- Брестская крепость: [52.0847, 23.6565]
- Пешеходная ул. Советская Брест: [52.0985, 23.7085]
Гродно: [53.6693, 23.8131]
- Старый замок Гродно: [53.6766, 23.8278]
- Новый замок Гродно: [53.6769, 23.8262]
- Коложская церковь: [53.6802, 23.8304]
Витебск: [55.1904, 30.2049]
- Летний амфитеатр Витебск: [55.1893, 30.2026]
- Успенский собор Витебск: [55.1891, 30.1999]
- Западная Двина Витебск набережная: [55.1885, 30.2000]
- Оз. Шо (природа, Витебская обл.): [55.4200, 28.9000]
- Лепельское озеро: [54.8764, 28.6913]
- Национальный парк Браславские озёра: [55.6380, 27.0380]
- Ельня болотный заповедник: [55.2000, 28.0000]
Гомель: [52.4345, 30.9754]
- Гомельский дворцово-парковый ансамбль: [52.4195, 31.0072]
Могилев: [53.9007, 30.3313]
- Мирский замок: [53.4511, 26.4733]
- Несвижский замок: [53.2228, 26.6889]
- Беловежская пуща (въезд): [52.7069, 23.8131]
- Полоцк: [55.4869, 28.7856]
- Спасо-Евфросиниевский монастырь Полоцк: [55.4893, 28.7917]
- Пинск: [52.1229, 26.0951]
- Лида: [53.8881, 25.3028]
- Лидский замок: [53.8879, 25.2976]
- Новогрудок: [53.5951, 25.8194]
- Замок Новогрудок руины: [53.5963, 25.8199]
- Августовский канал (Гродненская обл.): [53.6200, 23.5800]
- Нарочь озеро: [54.8986, 26.6975]
- Беловежская пуща центр: [52.5750, 23.8040]`,
      },
      ...(conversationHistory || []).slice(-6),
      { role: "user", content: userMessage },
    ];

    const response = await fetch(GROQ_API_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${GROQ_API_KEY}`,
      },
      body: JSON.stringify({
        model: "llama-3.3-70b-versatile",
        messages,
        temperature: 0.7,
        max_tokens: 2000,
      }),
    });

    if (!response.ok) {
      throw new Error(`Groq API error: ${response.statusText}`);
    }

    const data = await response.json();
    const content = data.choices[0]?.message?.content;

    if (!content) {
      throw new Error("No response from Groq API");
    }

    const jsonMatch = content.match(/\{[\s\S]*\}/);
    if (!jsonMatch) {
      throw new Error("Invalid JSON response");
    }

    const route = JSON.parse(jsonMatch[0]);
    if (Array.isArray(route.points)) {
      // Strip any point whose coordinates fall outside Belarus before further processing.
      route.points = route.points.map((p: { coordinates?: unknown }) => ({
        ...p,
        coordinates: normalizeLatLng(p.coordinates),
      }));
      route.points = route.points.filter((p: { coordinates?: unknown }) => {
        if (!Array.isArray(p.coordinates) || p.coordinates.length < 2) return false;
        return validateCoordinates(p.coordinates);
      });
      route.points = normalizeRoutePointOrder(route.points);
    }
    return NextResponse.json({ route });
  } catch (error) {
    console.error("Route generation error:", error);
    // Fallback маршрут
    return NextResponse.json({
      route: {
        destination: "Минск",
        description: "Классический маршрут по столице Беларуси",
        totalDuration: "1 день",
        points: [
          {
            name: "Площадь Независимости",
            description: "Одна из крупнейших площадей Европы",
            coordinates: [53.8938, 27.5474],
            category: "культура",
            estimatedTime: "30 минут",
            estimatedCost: 0,
          },
          {
            name: "Верхний город",
            description: "Исторический центр Минска",
            coordinates: [53.9045, 27.5615],
            category: "культура",
            estimatedTime: "1 час",
            estimatedCost: 0,
          },
        ],
        budget: { transport: 20, accommodation: 0, food: 30, activities: 10, total: 60 },
      },
    });
  }
}
