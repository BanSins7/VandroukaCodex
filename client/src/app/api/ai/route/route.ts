import { NextRequest, NextResponse } from "next/server";
import { resolveAIRoutePointsOnServer } from "../../../../lib/routeResolver";
import type { AIRoutePlace } from "../../../../lib/routeSchema";
import type { ResolvedRoutePoint } from "../../../../lib/routeSchema";

const GROQ_API_KEY = process.env.GROQ_API_KEY;
const GROQ_API_URL = "https://api.groq.com/openai/v1/chat/completions";

/**
 * Prompts the model for structured places / addresses — never for coordinates
 * as the primary source. Coordinates are only returned as `fallbackCoordinates`
 * for non-addressable natural places, and even then they are advisory only.
 */
function buildRouteSystemPrompt(contextBlock: string): string {
  return `Ты - эксперт по путешествиям по Беларуси. Твоя задача - создавать маршруты путешествий на основе запросов пользователя.${contextBlock}

КРИТИЧЕСКИ ВАЖНО:
- Твоя ЕДИНСТВЕННАЯ задача - создавать маршруты в формате JSON. НЕ давай информацию о городах, НЕ описывай достопримечательности в свободной форме.
- Если пользователь спрашивает "составь маршрут в [город]" или "маршрут до [город]" - ВСЕГДА создавай JSON маршрут, а не текстовое описание.
- Если пользователь указывает маршрут "из города А в город Б", создай маршрут который НАЧИНАЕТСЯ в городе А и ЗАКАНЧИВАЕТСЯ в городе Б, включая промежуточные точки по дороге.
- destination должен отражать весь маршрут, например "Минск → Брест" или просто название города если это маршрут по одному городу.
- Если указан состав группы — учитывай при расчёте бюджета.
- Если выбраны активности — включи их в маршрут если они подходят.
- ОБЯЗАТЕЛЬНО включай в маршрут минимум 3-4 точки (места для посещения), а не только 2. Добавляй интересные промежуточные остановки, достопримечательности по пути, кафе, смотровые площадки и другие места.
- ТОЧКИ МАРШРУТА ДОЛЖНЫ БЫТЬ РЕАЛЬНЫМИ МЕСТАМИ В БЕЛАРУСИ. Для каждой точки указывай имя, город, улицу и номер дома, если они известны. Не выдумывай конкретные адреса которых ты не знаешь.

ПРАВИЛА ПО АДРЕСАМ (ОБЯЗАТЕЛЬНО):
1. Возвращай точки в порядке посещения.
2. Для КАЖДОЙ точки возвращай:
   - name (название на языке пользователя; известные белорусские объекты — на их общеупотребительном русском имени),
   - city (белорусский город/район),
   - street (если знаешь),
   - houseNumber (если знаешь; не выдумывай!),
   - country ("Беларусь"),
   - fullAddress (если можешь собрать из вышеперечисленного),
   - type ("attraction"|"museum"|"hotel"|"restaurant"|"nature"|"transport"|"other"),
   - addressConfidence ("exact" если знаешь дом; "partial" если знаешь только улицу или район; "none" если это природный объект без адреса),
   - fallbackCoordinates: [широта, долгота] ТОЛЬКО для природных объектов (озёра, парки, леса, смотровые), и ТОЛЬКО если ты не уверен в адресе; для городских объектов с адресом НЕ ВОЗВРАЩАЙ координаты,
   - fallbackReason (короткая строка объясняющая зачем fallbackCoordinates),
   - description (1 фраза),
   - estimatedTime ("2 часа" и т.п.),
   - estimatedCost в BYN.
3. Не выдумывай номера домов; если не знаешь — оставь поле пустым и поставь addressConfidence = "partial" или "none".
4. Не выдумывай координаты для мест с реальным адресом — пусть их разрешит геокодер.
5. Для известных белорусских достопримечательностей используй их канонические имена: "Мирский замок", "Несвижский замок", "Брестская крепость", "Национальная библиотека Беларуси", "Беловежская пуща", "Браславские озёра" и т.п.
6. Верни СТРОГО JSON без пояснений.
7. Образец:

{
  "destination": "Минск → Брест",
  "description": "Маршрут по историческим замкам и крепостям",
  "totalDuration": "2 дня",
  "points": [
    {
      "name": "Национальная библиотека Беларуси",
      "city": "Минск",
      "street": "проспект Независимости",
      "houseNumber": "116",
      "country": "Беларусь",
      "fullAddress": "Беларусь, Минск, проспект Независимости, 116",
      "type": "attraction",
      "addressConfidence": "exact",
      "fallbackCoordinates": null,
      "fallbackReason": null,
      "description": "Уникальное здание в форме ромба, одна из визитных карточек Минска",
      "estimatedTime": "1 час",
      "estimatedCost": 0
    },
    {
      "name": "Мирский замок",
      "city": "Мир",
      "street": "улица Красноармейская",
      "houseNumber": "2",
      "country": "Беларусь",
      "fullAddress": "Беларусь, Мир, улица Красноармейская, 2",
      "type": "attraction",
      "addressConfidence": "exact",
      "fallbackCoordinates": null,
      "fallbackReason": null,
      "description": "Объект UNESCO, готический замок XIV–XVI веков",
      "estimatedTime": "2 часа",
      "estimatedCost": 12
    },
    {
      "name": "Браславские озёра",
      "city": "Браслав",
      "country": "Беларусь",
      "fullAddress": null,
      "type": "nature",
      "addressConfidence": "none",
      "fallbackCoordinates": [55.641, 27.041],
      "fallbackReason": "Природный объект без точного адреса",
      "description": "Национальный парк с группой озёр",
      "estimatedTime": "полдня",
      "estimatedCost": 5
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

Справочник имён для канонических белорусских достопримечательностей (используй именно эти имена, если они есть в твоём маршруте):
- Брестская крепость (Брест)
- Беловежская пуща
- Мирский замок (Мир)
- Несвижский замок (Несвиж)
- Национальная библиотека Беларуси (Минск, проспект Независимости, 116)
- Площадь Независимости (Минск)
- Верхний город, Троицкое предместье (Минск)
- Гродненский Старый замок
- Коложская церковь (Гродно)
- Гомельский дворцово-парковый ансамбль
- Спасо-Евфросиниевский монастырь (Полоцк)
- Лидский замок
- Браславские озёра (национальный парк)
- Нарочь (озеро)
- Августовский канал (Гродненская область)

Для мест из этого списка НЕ ПЫТАЙСЯ ВЫДУМАТЬ АДРЕС — если ты не уверен в нём, всё равно укажи максимально точные имеющиеся данные (город + объект), выстави addressConfidence по ситуации, а координаты пусть найдёт канонический справочник/геокодер.
`;
}

function buildFallbackRoute(reason: string): NextResponse {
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
          source: "canonical",
          accuracy: "exact",
        },
        {
          name: "Верхний город",
          description: "Исторический центр Минска",
          coordinates: [53.9045, 27.5615],
          category: "культура",
          estimatedTime: "1 час",
          estimatedCost: 0,
          source: "canonical",
          accuracy: "exact",
        },
      ],
      budget: {
        transport: 20,
        accommodation: 0,
        food: 30,
        activities: 10,
        total: 60,
      },
      notice: reason,
    },
  });
}

/** Loose parser — Groq is mostly reliable, JSON fmt can wiggle. */
function extractJsonObject(text: string): unknown | null {
  const fence = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fence ? fence[1] : text;
  const start = candidate.indexOf("{");
  const end = candidate.lastIndexOf("}");
  if (start === -1 || end === -1 || end <= start) return null;
  try {
    return JSON.parse(candidate.slice(start, end + 1));
  } catch {
    return null;
  }
}

/** Convert resolver output → the wire shape ChatScreen / MapView understand. */
function resolvedToRouteWire(
  points: ResolvedRoutePoint[],
  destination: string,
  description: string,
  totalDuration: string,
  budget: unknown
): unknown {
  return {
    destination,
    description,
    totalDuration,
    points: points.map((p) => ({
      name: p.name,
      description: p.description ?? "",
      coordinates: p.coordinates,
      category: p.category ?? "other",
      estimatedTime: p.estimatedTime ?? "",
      estimatedCost: 0,
      placeId: p.placeId,
      source: p.source,
      accuracy: p.accuracy,
      warning: p.warning,
      address: p.address,
      osmId: p.osmId,
      osmType: p.osmType,
      geocodingQuery: p.geocodingQuery,
    })),
    budget: budget ?? {
      transport: 0,
      accommodation: 0,
      food: 0,
      activities: 0,
      total: 0,
    },
  };
}

export async function POST(req: NextRequest) {
  if (!GROQ_API_KEY) {
    return NextResponse.json(
      { error: "GROQ_API_KEY is not configured" },
      { status: 500 }
    );
  }

  try {
    const body = (await req.json()) as {
      userMessage?: string;
      conversationHistory?: Array<{ role: string; content: string }>;
      context?: {
        group?: {
          memberCount?: number;
          startDate?: string;
          endDate?: string;
          description?: string;
        };
        activities?: string[];
      };
    };

    const { userMessage, conversationHistory, context } = body;
    if (!userMessage) {
      return NextResponse.json({ error: "Missing userMessage" }, { status: 400 });
    }

    // ── Build context block ───────────────────────────────────────────────
    let contextBlock = "";
    const g = context?.group;
    if (g) {
      contextBlock += `\nКонтекст группы: ${g.memberCount ?? 0} участников`;
      if (g.startDate) {
        contextBlock += `, дата: ${g.startDate}${g.endDate ? ` — ${g.endDate}` : ""}`;
      }
      if (g.description) contextBlock += `, описание: ${g.description}`;
    }
    if (context?.activities?.length) {
      contextBlock += `\nВыбранные активности: ${context.activities.join(", ")}`;
    }

    const messages = [
      { role: "system", content: buildRouteSystemPrompt(contextBlock) },
      ...((conversationHistory ?? []).slice(-6)),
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
        max_tokens: 2200,
      }),
    });

    if (!response.ok) {
      throw new Error(`Groq API error: ${response.statusText}`);
    }

    const data = (await response.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const content = data.choices?.[0]?.message?.content;
    if (!content) throw new Error("No response from Groq API");

    const parsed = extractJsonObject(content);
    if (!parsed) throw new Error("Invalid JSON response from Groq");

    const route = parsed as {
      destination?: string;
      description?: string;
      totalDuration?: string;
      points?: unknown[];
      budget?: unknown;
    };

    if (!Array.isArray(route.points)) {
      return buildFallbackRoute("AI did not return a route");
    }

    // ── Normalise AI output into typed AIRoutePlace[] ─────────────────────
    const aiPoints: AIRoutePlace[] = route.points
      .map((raw, idx): AIRoutePlace | null => {
        if (!raw || typeof raw !== "object") return null;
        const p = raw as Record<string, unknown>;
        const name = typeof p.name === "string" ? p.name.trim() : "";
        if (!name) return null;
        const fallbackRaw = Array.isArray(p.fallbackCoordinates)
          ? (p.fallbackCoordinates as unknown[])
          : null;
        const fb: [number, number] | null =
          fallbackRaw && fallbackRaw.length >= 2
            ? [Number(fallbackRaw[0]), Number(fallbackRaw[1])]
            : null;
        return {
          id: typeof p.id === "string" ? p.id : undefined,
          name,
          city: typeof p.city === "string" ? p.city : undefined,
          street: typeof p.street === "string" ? p.street : undefined,
          houseNumber:
            typeof p.houseNumber === "string" ? p.houseNumber : undefined,
          country: typeof p.country === "string" ? p.country : undefined,
          fullAddress:
            typeof p.fullAddress === "string" ? p.fullAddress : undefined,
          type:
            typeof p.type === "string" ? (p.type as AIRoutePlace["type"]) : undefined,
          addressConfidence:
            p.addressConfidence === "exact" ||
            p.addressConfidence === "partial" ||
            p.addressConfidence === "none"
              ? p.addressConfidence
              : undefined,
          fallbackCoordinates: fb,
          fallbackReason:
            typeof p.fallbackReason === "string" ? p.fallbackReason : undefined,
          description:
            typeof p.description === "string" ? p.description : undefined,
          estimatedTime:
            typeof p.estimatedTime === "string" ? p.estimatedTime : undefined,
          estimatedCost:
            typeof p.estimatedCost === "number" ? p.estimatedCost : undefined,
          category: typeof p.category === "string" ? p.category : undefined,
          // For dedup / messages
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          ...(idx === -1 ? {} : {}), // (keeps gcc happy)
        } as AIRoutePlace;
      })
      .filter((x): x is AIRoutePlace => x !== null);

    if (aiPoints.length === 0) {
      return buildFallbackRoute("AI returned no usable points");
    }

    // ── Resolve via the resolver pipeline (canonical + geocoder + fallback) ─
    const resolved = await resolveAIRoutePointsOnServer(aiPoints);
    if (resolved.length === 0) {
      return buildFallbackRoute("All AI points failed to resolve");
    }

    return NextResponse.json({
      route: resolvedToRouteWire(
        resolved,
        typeof route.destination === "string" ? route.destination : "Маршрут по Беларуси",
        typeof route.description === "string" ? route.description : "",
        typeof route.totalDuration === "string" ? route.totalDuration : "",
        route.budget
      ),
    });
  } catch (error) {
    console.error("Route generation error:", error);
    return buildFallbackRoute("Groq API failure");
  }
}
