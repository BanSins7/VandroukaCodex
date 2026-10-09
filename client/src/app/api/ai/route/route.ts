import { NextRequest, NextResponse } from "next/server";
import { createChatCompletion, isAiConfigured } from "@/lib/aiProvider";
import { appendRagToSystemPromptWithMeta } from "@/lib/ragContext";

type RoutePlace = {
  id: string;
  name: string;
  nameEn?: string | null;
  description: string;
  category: string;
  sourceCategory?: string | null;
  rating: number;
  price: string;
  duration: string;
  image: string;
  coordinates: [number, number];
  city?: string | null;
  region?: string | null;
  entryFee?: number | null;
  workingHours?: string | null;
  bestSeason?: string | null;
};

function backendOrigin(): string {
  return (process.env.BACKEND_URL ?? "http://localhost:4000").replace(/\/$/, "");
}

async function fetchRoutePlaces(query: string, includeIds: string[] = []): Promise<RoutePlace[]> {
  const token = process.env.SERVICE_TOKEN;
  if (!token) return [];

  const res = await fetch(`${backendOrigin()}/api/rag/route-places`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-service-token": token,
    },
    body: JSON.stringify({ query, includeIds, limit: 60 }),
    signal: AbortSignal.timeout(12000),
  });

  if (!res.ok) return [];
  const data = (await res.json()) as { places?: RoutePlace[] };
  return Array.isArray(data.places) ? data.places : [];
}

function extractCurrentRouteIds(context: unknown): string[] {
  if (!context || typeof context !== "object") return [];
  const routePoints = (context as { routePoints?: unknown }).routePoints;
  return Array.isArray(routePoints)
    ? routePoints.filter((id): id is string => typeof id === "string")
    : [];
}

function routePlacePromptBlock(places: RoutePlace[]): string {
  return places
    .map((place) => [
      `id=${place.id}`,
      `name=${place.nameEn || place.name}`,
      `city=${place.city ?? ""}`,
      `region=${place.region ?? ""}`,
      `category=${place.sourceCategory || place.category}`,
      `rating=${place.rating}`,
      `duration=${place.duration}`,
      `entryFee=${place.entryFee ?? 0}`,
      `workingHours=${place.workingHours ?? ""}`,
    ].join("; "))
    .join("\n");
}

function parseSelectedIds(text: string, allowed: Set<string>): string[] {
  let raw: unknown = null;
  try {
    raw = JSON.parse(text);
  } catch {
    const match = text.match(/\{[\s\S]*\}/);
    if (match) {
      try {
        raw = JSON.parse(match[0]);
      } catch {
        raw = null;
      }
    }
  }

  const ids = raw && typeof raw === "object" && Array.isArray((raw as { placeIds?: unknown }).placeIds)
    ? (raw as { placeIds: unknown[] }).placeIds
    : [];

  const seen = new Set<string>();
  return ids.filter((id): id is string => {
    if (typeof id !== "string" || !allowed.has(id) || seen.has(id)) return false;
    seen.add(id);
    return true;
  });
}

function extractTransportPreference(context: unknown): string | null {
  if (!context || typeof context !== "object") return null;
  const ctx = context as Record<string, unknown>;
  const transport = ctx.transport as Record<string, unknown> | undefined;
  return (transport?.preferredTransport as string) ?? (ctx.preferredTransport as string) ?? null;
}

function numberFromContext(context: unknown, keys: string[]): number {
  if (!context || typeof context !== "object") return 0;
  const ctx = context as Record<string, unknown>;
  for (const key of keys) {
    const value = ctx[key];
    if (typeof value === "number" && Number.isFinite(value)) return value;
    if (typeof value === "string" && value.trim()) {
      const parsed = Number(value);
      if (Number.isFinite(parsed)) return parsed;
    }
  }
  return 0;
}

function budgetByn(context: unknown): number {
  return Math.max(0, Math.min(1_000_000, Math.round(numberFromContext(context, ["budgetPlanned", "budgetAmount", "totalBudget"]))));
}

function memberCount(context: unknown): number {
  return Math.max(1, Math.round(numberFromContext(context, ["memberCount", "travelerCount"]) || 1));
}

function routeDays(context: unknown): number {
  if (!context || typeof context !== "object") return 3;
  const ctx = context as Record<string, unknown>;
  const start = typeof ctx.startDate === "string" ? ctx.startDate : "";
  const end = typeof ctx.endDate === "string" ? ctx.endDate : "";
  if (!start || !end) return 3;
  const ms = new Date(`${end.slice(0, 10)}T00:00:00`).getTime() - new Date(`${start.slice(0, 10)}T00:00:00`).getTime();
  if (!Number.isFinite(ms) || ms < 0) return 3;
  return Math.max(1, Math.min(14, Math.round(ms / 86_400_000) + 1));
}

function routeBudgetEstimate(selectedPlaces: RoutePlace[], context: unknown) {
  const people = memberCount(context);
  const days = routeDays(context);
  const nights = Math.max(0, days - 1);
  const transportPref = extractTransportPreference(context) ?? "mixed";
  const zero = budgetByn(context) === 0;
  const transport = zero
    ? 0
    : transportPref === "car"
      ? Math.max(35, selectedPlaces.length * 22)
      : selectedPlaces.length * 12 * people;
  const accommodation = zero ? 0 : nights * people * 70;
  const food = zero ? 0 : days * people * 28;
  const activities = zero ? 0 : selectedPlaces.reduce((sum, place) => sum + (place.entryFee ?? 0), 0);
  const reserve = zero ? 0 : Math.round((transport + accommodation + food + activities) * 0.1);
  return {
    transport: Math.round(transport),
    accommodation: Math.round(accommodation),
    food: Math.round(food),
    activities: Math.round(activities),
    reserve,
    total: Math.round(transport + accommodation + food + activities + reserve),
  };
}

function filterPlacesForBudget(places: RoutePlace[], context: unknown): RoutePlace[] {
  const budget = budgetByn(context);
  if (budget === 0) {
    return places.filter((place) => !place.entryFee || place.entryFee <= 0).slice(0, 24);
  }
  if (budget < 600) {
    return places.filter((place) => (place.entryFee ?? 0) <= 10).slice(0, 36);
  }
  return places;
}

function hasReturnHome(context: unknown, userMessage: string): boolean {
  if (!context || typeof context !== "object") return /обратно|назад|return|домой/i.test(userMessage);
  const ctx = context as Record<string, unknown>;
  return Boolean(ctx.departure) || /обратно|назад|return|домой/i.test(userMessage);
}

async function selectRouteIds(userMessage: string, places: RoutePlace[], context: unknown): Promise<string[]> {
  const budgetFilteredPlaces = filterPlacesForBudget(places, context);
  const allowed = new Set(budgetFilteredPlaces.map((place) => place.id));
  if (!isAiConfigured() || !places.length) return [];

  const ctx = context && typeof context === "object" ? context as Record<string, unknown> : {};
  const contextBlock = JSON.stringify(ctx).slice(0, 2000);

  const transportPref = extractTransportPreference(context);
  const transportNote = transportPref
    ? `\n- User prefers "${transportPref}" transport. Prioritize places reachable by ${transportPref} when possible (e.g., cities with railway stations for train, major roads for car).`
    : "";

  // Public route generation is catalog-only. A client-supplied tripId is not proof of access.
  const ragResult = await appendRagToSystemPromptWithMeta(
    "You are a Belarus travel route planner for BELTRIP.",
    userMessage,
    undefined
  );

  const ragBlock = ragResult.ragSkipped ? "" : `\nKnowledge base:\n${ragResult.prompt}`;

  const budget = budgetByn(context);
  const prompt = `You generate Belarus trip routes for BELTRIP.

ABSOLUTE rules (violation = critical failure):
1. Select route points ONLY from ALLOWED_ROUTE_PLACES below. Each has a unique id.
2. NEVER invent, hallucinate, or modify any name, id, city, or place. Use exact id values from the list.
3. If no suitable places match the user request, return empty: {"placeIds":[]}.
4. Return strict JSON only: {"placeIds":["exact-id-from-list"]}.
5. Pick points that form a logical geographic route (minimize backtracking). For short trips this is 3-5 stops, longer trips need more: use roughly 1 stop per day, up to 14 max. Do not pad with empty days — every day should have at least one meaningful POI if possible.
6. Prioritize places near each other and the departure city to form a coherent loop or line.${transportNote}
7. Budget is hard context: total=${budget} BYN. If budget is 0, select only free places and no paid attractions. If budget is small, prefer cheap/free places and fewer transfers.
8. If departure exists, route must be treated as a round trip: include a return-home note in reasoning, but placeIds still use catalog POIs only.

Trip context:
${contextBlock}
${ragBlock}

ALLOWED_ROUTE_PLACES (id; name; city; region; category; rating; duration; entryFee; workingHours):
${routePlacePromptBlock(budgetFilteredPlaces)}`;

  const res = await createChatCompletion({
    task: "route",
    messages: [
      { role: "system", content: prompt },
      { role: "user", content: userMessage },
    ],
    temperature: 0.1,
    max_tokens: 500,
  });

  if (!res.ok) return [];
  const data = await res.json();
  const selected = parseSelectedIds(data.choices?.[0]?.message?.content ?? "", allowed);
  return selected.length ? selected : [];
}

function buildRoute(userMessage: string, selectedPlaces: RoutePlace[], context: unknown = {}, isEnglish = false) {
  const t = (ru: string, en: string) => isEnglish ? en : ru;
  const destination = selectedPlaces.length
    ? selectedPlaces.map((place) => place.city || place.name).filter(Boolean).slice(0, 3).join(" → ")
    : "";

  return {
    destination,
    description: selectedPlaces.length
      ? [
          t("Маршрут построен только из проверенных мест каталога BELTRIP.", "Route built only from verified places in BELTRIP catalog."),
          budgetByn(context) === 0
            ? t("Бюджет 0 BYN: выбраны только бесплатные места; платные переезды/отели/билеты не добавлены.", "Budget 0 BYN: only free places selected; paid transfers/hotels/tickets not included.")
            : null,
          hasReturnHome(context, userMessage)
            ? t("Финальный переезд обратно к месту отправления нужно учесть в транспорте и времени.", "Final transfer back to departure point must be accounted in transport and time.")
            : t("Если нужно возвращаться домой, уточните место возвращения — добавлю обратный плечо.", "If you need to return home, specify the return point — I'll add the return leg."),
          t("Время и цены — оценка, проверяйте расписания, часы работы и источники перед поездкой.", "Time and prices are estimates — verify schedules, opening hours and sources before traveling."),
        ].filter(Boolean).join(" ")
      : t("Не удалось подобрать подходящие места из каталога. Попробуйте уточнить запрос — например, «замки Беларуси» или «природа Браславских озёр».", "Could not find suitable places from the catalog. Try refining your request — for example, \"castles of Belarus\" or \"nature of Braslav Lakes\"."),
    totalDuration: selectedPlaces.length <= 3 ? (isEnglish ? "1 day" : "1 день") : (isEnglish ? "2–3 days" : "2–3 дня"),
    points: selectedPlaces.map((place) => ({
      id: place.id,
      name: place.name,
      description: place.description,
      coordinates: place.coordinates,
      category: place.sourceCategory || place.category,
      estimatedTime: place.duration,
      estimatedCost: place.entryFee ?? 0,
      image: place.image,
    })),
    budget: routeBudgetEstimate(selectedPlaces, context),
    source: "rag-location-catalog",
    query: userMessage,
  };
}

export async function POST(req: NextRequest) {
  try {
    const { userMessage = "", context } = await req.json();
    const acceptLang = req.headers.get("accept-language") ?? "";
    const isEnglish = acceptLang.startsWith("en") || String((context as Record<string, unknown> | null)?.language ?? "").startsWith("en");
    const places = await fetchRoutePlaces(userMessage, extractCurrentRouteIds(context));
    const selectedIds = await selectRouteIds(userMessage, places, context);
    const selectedSet = new Set(selectedIds);
    const selectedPlaces = places.filter((place) => selectedSet.has(place.id));

    return NextResponse.json({ route: buildRoute(userMessage, selectedPlaces, context, isEnglish) });
  } catch (error) {
    console.error("Route generation error:", error);
    return NextResponse.json({
      route: buildRoute("", []),
    });
  }
}
