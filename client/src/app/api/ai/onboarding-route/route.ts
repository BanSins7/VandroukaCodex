import { NextRequest, NextResponse } from "next/server";
import { createChatCompletion, isAiConfigured } from "@/lib/aiProvider";
import { getAttractionById } from "@/constants/attractions";
import { generateRoute } from "@/onboarding/routeGenerator";
import type {
  DepartureLocation,
  TravelDates,
  TripGoal,
} from "@/onboarding/onboardingTypes";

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

type RouteCommandMode = "append" | "replace" | "remove" | "reorder" | "none";

type RouteCommand = {
  mode: RouteCommandMode;
  placeIds: string[];
};

type RequestBody = {
  action?: "suggest" | "command";
  message?: string;
  currentRouteIds?: string[];
  recommendedPlaceIds?: string[];
  context?: {
    tripGoal?: string;
    departureCity?: string;
    departureLat?: number;
    departureLng?: number;
    dateRange?: string;
    language?: string;
    budgetMode?: string;
    budgetAmount?: number;
    budgetCurrency?: string;
  };
};

const MODE_SET = new Set<RouteCommandMode>(["append", "replace", "remove", "reorder", "none"]);

function backendOrigin(): string {
  return (process.env.BACKEND_URL ?? "http://localhost:4000").replace(/\/$/, "");
}

function routeDays(dateRange?: string): number {
  const dates = (dateRange ?? "").match(/\d{4}-\d{2}-\d{2}/g);
  if (!dates || dates.length < 2) return 3;
  const start = new Date(dates[0]).getTime();
  const end = new Date(dates[1]).getTime();
  if (!Number.isFinite(start) || !Number.isFinite(end) || end < start) return 3;
  return Math.min(7, Math.max(1, Math.round((end - start) / 86400000) + 1));
}

function uniqueValid(ids: unknown[], allowed: Set<string>): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const id of ids) {
    if (typeof id !== "string" || !allowed.has(id) || seen.has(id)) continue;
    seen.add(id);
    result.push(id);
  }
  return result;
}

function buildRouteQuery(body: RequestBody): string {
  const budgetLine =
    body.context?.budgetMode === "no-limit"
      ? "budget: no limit"
      : body.context?.budgetAmount != null
        ? `budget: ${body.context.budgetAmount} ${body.context.budgetCurrency ?? "BYN"}`
        : "";

  return [
    body.message,
    body.context?.tripGoal ? `trip goal: ${body.context.tripGoal}` : "",
    body.context?.departureCity ? `departure city: ${body.context.departureCity}` : "",
    body.context?.dateRange ? `dates: ${body.context.dateRange}` : "",
    budgetLine,
  ].filter(Boolean).join("\n");
}

function parseContextDates(dateRange?: string): TravelDates {
  const dates = (dateRange ?? "").match(/\d{4}-\d{2}-\d{2}/g);
  return {
    departureDate: dates?.[0] ?? null,
    returnDate: dates?.[1] ?? null,
    flexibleDates: false,
  };
}

function attractionToRoutePlace(id: string): RoutePlace | null {
  const attraction = getAttractionById(id);
  if (!attraction) return null;

  return {
    id: attraction.id,
    name: attraction.name,
    nameEn: attraction.nameEn,
    description: attraction.description,
    category: attraction.category,
    sourceCategory: attraction.category,
    rating: attraction.rating,
    price: attraction.entryFee != null ? `${attraction.entryFee} BYN` : "Уточнять",
    duration: attraction.estimatedTime,
    image: attraction.image,
    coordinates: attraction.coordinates,
    city: attraction.city,
    region: attraction.region,
    entryFee: attraction.entryFee,
    workingHours: attraction.workingHours ?? null,
    bestSeason: attraction.bestSeason ?? null,
  };
}

function fallbackCatalogPlaces(body: RequestBody): RoutePlace[] {
  const goal = (body.context?.tripGoal ?? "culture") as TripGoal;
  const departure: DepartureLocation = {
    label: body.context?.departureCity ?? "Minsk",
    city: body.context?.departureCity ?? "Minsk",
    lat: body.context?.departureLat,
    lng: body.context?.departureLng,
    source: "default",
  };
  const { routePlaceIds, recommendedIds } = generateRoute(
    goal,
    departure,
    parseContextDates(body.context?.dateRange),
  );

  const seen = new Set<string>();
  return [...routePlaceIds, ...recommendedIds].flatMap((id) => {
    if (seen.has(id)) return [];
    seen.add(id);
    const place = attractionToRoutePlace(id);
    return place ? [place] : [];
  });
}

async function fetchRoutePlaces(body: RequestBody, limit = 60): Promise<RoutePlace[]> {
  const token = process.env.SERVICE_TOKEN;
  if (!token) return [];

  const res = await fetch(`${backendOrigin()}/api/rag/route-places`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-service-token": token,
    },
    body: JSON.stringify({
      query: buildRouteQuery(body),
      limit,
      includeIds: body.currentRouteIds ?? [],
    }),
    signal: AbortSignal.timeout(12000),
  });

  if (!res.ok) return [];
  const data = (await res.json()) as { places?: RoutePlace[] };
  return Array.isArray(data.places) ? data.places : [];
}

function routePlacePromptBlock(places: RoutePlace[]): string {
  return places
    .map((place) => {
      const name = place.nameEn || place.name;
      const category = place.sourceCategory || place.category;
      return [
        `id=${place.id}`,
        `name=${name}`,
        `city=${place.city ?? ""}`,
        `region=${place.region ?? ""}`,
        `category=${category}`,
        `rating=${place.rating}`,
        `duration=${place.duration}`,
      ].join("; ");
    })
    .join("\n");
}

function parseJsonObject(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    const match = text.match(/\{[\s\S]*\}/);
    if (!match) return null;
    try {
      return JSON.parse(match[0]);
    } catch {
      return null;
    }
  }
}

function normalizeCommand(raw: unknown, allowed: Set<string>): { reply: string; command: RouteCommand } {
  if (!raw || typeof raw !== "object") {
    return { reply: "No matching catalog places found.", command: { mode: "none", placeIds: [] } };
  }

  const obj = raw as Record<string, unknown>;
  const rawCommand = obj.command && typeof obj.command === "object"
    ? (obj.command as Record<string, unknown>)
    : {};
  const mode = MODE_SET.has(rawCommand.mode as RouteCommandMode)
    ? (rawCommand.mode as RouteCommandMode)
    : "none";
  const placeIds = uniqueValid(Array.isArray(rawCommand.placeIds) ? rawCommand.placeIds : [], allowed);
  const safeMode = mode !== "none" && placeIds.length > 0 ? mode : "none";
  const reply = typeof obj.reply === "string" && obj.reply.trim()
    ? obj.reply.trim().slice(0, 140)
    : safeMode === "none"
      ? "No matching catalog places found."
      : "Route updated from verified catalog places.";

  return {
    reply,
    command: {
      mode: safeMode,
      placeIds: safeMode === "none" ? [] : placeIds,
    },
  };
}

function suggestRoute(places: RoutePlace[], body: RequestBody) {
  const maxStops = Math.min(Math.max(routeDays(body.context?.dateRange) + 1, 3), 6);
  const routeIds = places.slice(0, maxStops).map((place) => place.id);
  const recommendedIds = places.slice(maxStops, maxStops + 6).map((place) => place.id);

  return {
    reply: routeIds.length
      ? "Picked verified catalog places."
      : "No matching catalog places found.",
    command: {
      mode: routeIds.length ? "replace" : "none",
      placeIds: routeIds,
    } satisfies RouteCommand,
    recommendedPlaceIds: recommendedIds,
    places,
  };
}

async function commandRoute(places: RoutePlace[], body: RequestBody) {
  const allowed = new Set(places.map((place) => place.id));
  if (!places.length) {
    return {
      reply: "No matching catalog places found.",
      command: { mode: "none", placeIds: [] } satisfies RouteCommand,
      recommendedPlaceIds: [],
      places,
    };
  }

  if (!isAiConfigured()) {
    return {
      reply: "AI is not configured; route unchanged.",
      command: { mode: "none", placeIds: [] } satisfies RouteCommand,
      recommendedPlaceIds: places.slice(0, 6).map((place) => place.id),
      places,
    };
  }

  const currentRouteIds = uniqueValid(body.currentRouteIds ?? [], allowed);
  const prompt = `You are Alesya, the Vandrouka guide inside the route-map onboarding step.

Hard rules:
- Choose route stops ONLY from ALLOWED_ROUTE_PLACES.
- Never invent ids, names, coordinates, cities, images, or new places.
- Never use general knowledge, web results, model memory, or places outside this list.
- If no listed place fits, return mode "none".
- Return strict JSON only, no markdown.

Schema:
{
  "reply": "short user-facing phrase, max 90 characters",
  "command": {
    "mode": "append|replace|remove|reorder|none",
    "placeIds": ["id from ALLOWED_ROUTE_PLACES"]
  }
}

Current route ids:
${currentRouteIds.length ? currentRouteIds.join(", ") : "empty"}

Context:
goal=${body.context?.tripGoal ?? ""}
departure=${body.context?.departureCity ?? ""}
dates=${body.context?.dateRange ?? ""}
language=${body.context?.language ?? "ru"}

ALLOWED_ROUTE_PLACES:
${routePlacePromptBlock(places)}`;

  const aiRes = await createChatCompletion({
    messages: [
      { role: "system", content: prompt },
      { role: "user", content: body.message ?? "" },
    ],
    temperature: 0.1,
    max_tokens: 500,
  });

  if (!aiRes.ok) {
    throw new Error(`AI API error: ${aiRes.statusText}`);
  }

  const data = await aiRes.json();
  const text = data.choices?.[0]?.message?.content ?? "";
  const normalized = normalizeCommand(parseJsonObject(text), allowed);

  return {
    ...normalized,
    recommendedPlaceIds: places
      .map((place) => place.id)
      .filter((id) => !normalized.command.placeIds.includes(id))
      .slice(0, 6),
    places,
  };
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as RequestBody;
    const action = body.action === "command" ? "command" : "suggest";
    let places = await fetchRoutePlaces(body, action === "command" ? 60 : 24);
    if (places.length === 0) {
      places = fallbackCatalogPlaces(body);
    }

    if (action === "suggest") {
      return NextResponse.json(suggestRoute(places, body));
    }

    return NextResponse.json(await commandRoute(places, body));
  } catch (error) {
    console.error("[onboarding-route] error:", error);
    return NextResponse.json(
      {
        reply: "Could not load verified route places.",
        command: { mode: "none", placeIds: [] },
        recommendedPlaceIds: [],
        places: [],
      },
      { status: 200 }
    );
  }
}
