import { NextRequest, NextResponse } from "next/server";
import { createChatCompletion, isAiConfigured } from "@/lib/aiProvider";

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

async function selectRouteIds(userMessage: string, places: RoutePlace[], context: unknown): Promise<string[]> {
  const allowed = new Set(places.map((place) => place.id));
  if (!isAiConfigured()) return places.slice(0, 5).map((place) => place.id);

  const contextBlock = context && typeof context === "object"
    ? JSON.stringify(context).slice(0, 1200)
    : "";

  const prompt = `You generate Belarus trip routes for Vandrouka.

Hard rules:
- Select route points ONLY from ALLOWED_ROUTE_PLACES.
- Never invent names, ids, coordinates, cities, images, or extra stops.
- If there are no suitable places, return an empty placeIds array.
- Return strict JSON only: {"placeIds":["id-from-list"]}.
- Use 3-6 points unless the user asks for a shorter route.

Context:
${contextBlock}

ALLOWED_ROUTE_PLACES:
${routePlacePromptBlock(places)}`;

  const res = await createChatCompletion({
    messages: [
      { role: "system", content: prompt },
      { role: "user", content: userMessage },
    ],
    temperature: 0.1,
    max_tokens: 500,
  });

  if (!res.ok) return places.slice(0, 5).map((place) => place.id);
  const data = await res.json();
  const selected = parseSelectedIds(data.choices?.[0]?.message?.content ?? "", allowed);
  return selected.length ? selected : places.slice(0, 5).map((place) => place.id);
}

function buildRoute(userMessage: string, selectedPlaces: RoutePlace[]) {
  const destination = selectedPlaces.length
    ? selectedPlaces.map((place) => place.city || place.name).filter(Boolean).slice(0, 3).join(" -> ")
    : "Belarus route";

  return {
    destination,
    description: selectedPlaces.length
      ? "Route built only from verified Vandrouka catalog places."
      : "No suitable verified catalog places found.",
    totalDuration: selectedPlaces.length <= 3 ? "1 day" : "2-3 days",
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
