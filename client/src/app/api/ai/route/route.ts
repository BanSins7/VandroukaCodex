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

async function selectRouteIds(userMessage: string, places: RoutePlace[], context: unknown): Promise<string[]> {
  const allowed = new Set(places.map((place) => place.id));
  if (!isAiConfigured() || !places.length) return [];

  const ctx = context && typeof context === "object" ? context as Record<string, unknown> : {};
  const contextBlock = JSON.stringify(ctx).slice(0, 2000);

  const transportPref = extractTransportPreference(context);
  const transportNote = transportPref
    ? `\n- User prefers "${transportPref}" transport. Prioritize places reachable by ${transportPref} when possible (e.g., cities with railway stations for train, major roads for car).`
    : "";

  const tripId = ctx.tripId as string | undefined;
  const ragResult = await appendRagToSystemPromptWithMeta(
    "You are a Belarus travel route planner for Vandrouka.",
    userMessage,
    tripId
  );

  const ragBlock = ragResult.ragSkipped ? "" : `\nKnowledge base:\n${ragResult.prompt}`;

  const prompt = `You generate Belarus trip routes for Vandrouka.

ABSOLUTE rules (violation = critical failure):
1. Select route points ONLY from ALLOWED_ROUTE_PLACES below. Each has a unique id.
2. NEVER invent, hallucinate, or modify any name, id, city, or place. Use exact id values from the list.
3. If no suitable places match the user request, return empty: {"placeIds":[]}.
4. Return strict JSON only: {"placeIds":["exact-id-from-list"]}.
5. Pick 3-6 points that form a logical geographic route (minimize backtracking).
6. Prioritize places near each other and the departure city to form a coherent loop or line.${transportNote}

Trip context:
${contextBlock}
${ragBlock}

ALLOWED_ROUTE_PLACES (id; name; city; region; category; rating; duration; entryFee; workingHours):
${routePlacePromptBlock(places)}`;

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

function buildRoute(userMessage: string, selectedPlaces: RoutePlace[]) {
  const destination = selectedPlaces.length
    ? selectedPlaces.map((place) => place.city || place.name).filter(Boolean).slice(0, 3).join(" → ")
    : "";

  return {
    destination,
    description: selectedPlaces.length
      ? "Маршрут построен только из проверенных мест каталога Vandrouka."
      : "Не удалось подобрать подходящие места из каталога. Попробуйте уточнить запрос — например, «замки Беларуси» или «природа Браславских озёр».",
    totalDuration: selectedPlaces.length <= 3 ? "1 день" : "2–3 дня",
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
    budget: {
      transport: selectedPlaces.length * 20,
      accommodation: selectedPlaces.length > 3 ? 120 : 0,
      food: selectedPlaces.length * 25,
      activities: selectedPlaces.reduce((sum, place) => sum + (place.entryFee ?? 0), 0),
      total: selectedPlaces.length * 45 + (selectedPlaces.length > 3 ? 120 : 0),
    },
    source: "rag-location-catalog",
    query: userMessage,
  };
}

export async function POST(req: NextRequest) {
  try {
    const { userMessage = "", context } = await req.json();
    const places = await fetchRoutePlaces(userMessage, extractCurrentRouteIds(context));
    const selectedIds = await selectRouteIds(userMessage, places, context);
    const selectedSet = new Set(selectedIds);
    const selectedPlaces = places.filter((place) => selectedSet.has(place.id));

    return NextResponse.json({ route: buildRoute(userMessage, selectedPlaces) });
  } catch (error) {
    console.error("Route generation error:", error);
    return NextResponse.json({
      route: buildRoute("", []),
    });
  }
}
