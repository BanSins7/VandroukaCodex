import { NextRequest, NextResponse } from "next/server";
import { createChatCompletion, isAiConfigured } from "@/lib/aiProvider";
import { orderPlacesFromDeparture } from "@/lib/routeGeo";
import { convertCurrency } from "@/lib/currencyRates";

type RoutePlace = {
  id: string;
  name: string;
  displayName?: string | null;
  names?: {
    ru?: string;
    en?: string;
    be?: string;
    zh?: string;
  } | null;
  nameRu?: string | null;
  nameEn?: string | null;
  nameBe?: string | null;
  nameZh?: string | null;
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
    customTripGoal?: string;
    departureCity?: string;
    departureLat?: number;
    departureLng?: number;
    dateRange?: string;
    language?: string;
    budgetMode?: string;
    budgetAmount?: number;
    budgetCurrency?: string;
    budgetAllocation?: {
      transport?: number;
      stay?: number;
      food?: number;
      fun?: number;
    };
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
  return Math.min(14, Math.max(1, Math.round((end - start) / 86400000) + 1));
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
    "include verified nearby hotels, hostels, restaurants and cafes as separate service candidates",
    body.context?.tripGoal ? `trip goal: ${body.context.tripGoal}` : "",
    body.context?.customTripGoal ? `custom user goal: ${body.context.customTripGoal}` : "",
    body.context?.departureCity ? `departure city: ${body.context.departureCity}` : "",
    body.context?.departureLat != null ? `departure lat: ${body.context.departureLat}` : "",
    body.context?.departureLng != null ? `departure lng: ${body.context.departureLng}` : "",
    body.context?.dateRange ? `dates: ${body.context.dateRange}` : "",
    budgetLine,
    body.context?.budgetAllocation
      ? `budget allocation: transport ${body.context.budgetAllocation.transport ?? ""}%, stay ${body.context.budgetAllocation.stay ?? ""}%, food ${body.context.budgetAllocation.food ?? ""}%, fun ${body.context.budgetAllocation.fun ?? ""}%`
      : "",
  ].filter(Boolean).join("\n");
}

function serviceKind(place: RoutePlace): "accommodation" | "restaurant" | null {
  const value = `${place.category} ${place.sourceCategory ?? ""}`.toLowerCase();
  if (/(hotel|hostel|accommodation|lodging|stay|overnight)/.test(value)) return "accommodation";
  if (/(food|restaurant|cafe|meal|lunch|dinner)/.test(value)) return "restaurant";
  return null;
}

function budgetAwareAttractions(places: RoutePlace[], body: RequestBody): RoutePlace[] {
  if (body.context?.budgetMode === "no-limit") return places;
  const total = Number(body.context?.budgetAmount ?? 0);
  if (!Number.isFinite(total) || total <= 0) return places.filter((place) => (place.entryFee ?? 0) <= 0);
  const funPercent = Math.max(0, Number(body.context?.budgetAllocation?.fun ?? 0));
  const funLimitByn = convertCurrency(
    total * funPercent / 100,
    body.context?.budgetCurrency ?? "BYN",
    "BYN",
  );
  let spent = 0;
  return [...places]
    .sort((a, b) => (a.entryFee ?? 0) - (b.entryFee ?? 0) || b.rating - a.rating)
    .filter((place) => {
      const fee = Math.max(0, Number(place.entryFee ?? 0));
      if (spent + fee > funLimitByn) return false;
      spent += fee;
      return true;
    });
}

function budgetAllowsService(place: RoutePlace, body: RequestBody): boolean {
  if (body.context?.budgetMode === "no-limit") return true;
  const kind = serviceKind(place);
  if (!kind) return true;
  const allocation = body.context?.budgetAllocation;
  return kind === "accommodation"
    ? Number(allocation?.stay ?? 0) > 0
    : Number(allocation?.food ?? 0) > 0;
}

const GOAL_TO_CATALOG_CATEGORY: Record<string, string> = {
  culture: "culture",
  castles: "culture",
  nature: "nature",
  gastro: "food",
  active: "entertainment",
  family: "entertainment",
};

type CatalogApiItem = {
  id: string;
  name: string;
  displayName?: string | null;
  names?: RoutePlace["names"];
  nameRu?: string | null;
  nameEn?: string;
  nameBe?: string | null;
  nameZh?: string | null;
  description: string;
  category: string;
  sourceCategory?: string;
  rating: number;
  price: string;
  duration: string;
  image: string;
  coordinates: [number, number];
  city?: string;
  region?: string;
  entryFee?: number;
  workingHours?: string;
  bestSeason?: string;
};

function catalogItemToRoutePlace(item: CatalogApiItem): RoutePlace {
  return {
    id: item.id,
    name: item.name,
    displayName: item.displayName ?? item.name,
    names: item.names ?? null,
    nameRu: item.nameRu ?? item.names?.ru ?? null,
    nameEn: item.nameEn ?? null,
    nameBe: item.nameBe ?? item.names?.be ?? null,
    nameZh: item.nameZh ?? item.names?.zh ?? null,
    description: item.description,
    category: item.category,
    sourceCategory: item.sourceCategory ?? null,
    rating: item.rating,
    price: item.price,
    duration: item.duration,
    image: item.image,
    coordinates: item.coordinates,
    city: item.city ?? null,
    region: item.region ?? null,
    entryFee: item.entryFee ?? null,
    workingHours: item.workingHours ?? null,
    bestSeason: item.bestSeason ?? null,
  };
}

async function fetchCatalogPlacesFallback(body: RequestBody, limit = 24): Promise<RoutePlace[]> {
  const category = GOAL_TO_CATALOG_CATEGORY[body.context?.tripGoal ?? "culture"] ?? "culture";
  const url = new URL(`${backendOrigin()}/api/locations/catalog`);
  url.searchParams.set("category", category);
  url.searchParams.set("limit", String(Math.min(limit, 48)));
  url.searchParams.set("page", "1");

  try {
    const res = await fetch(url.toString(), { signal: AbortSignal.timeout(10000) });
    if (!res.ok) return [];
    const data = (await res.json()) as { items?: CatalogApiItem[] };
    return (data.items ?? []).map(catalogItemToRoutePlace);
  } catch {
    return [];
  }
}

function commandSearchHint(message?: string): { q: string; category: string; label: string } | null {
  const text = (message ?? "").toLowerCase().replace(/ё/g, "е");
  if (!/(добав|включ|закин|докин|постав|add|include)/i.test(text)) return null;
  if (/(замок|castle)/i.test(text)) return { q: /castle/i.test(text) ? "castle" : "замок", category: "culture", label: "замок" };
  if (/(дворец|palace)/i.test(text)) return { q: /palace/i.test(text) ? "palace" : "дворец", category: "culture", label: "дворец" };
  if (/(музе|museum)/i.test(text)) return { q: /museum/i.test(text) ? "museum" : "музей", category: "culture", label: "музей" };
  return null;
}

async function fetchCatalogPlacesByHint(hint: { q: string; category: string }, limit = 18): Promise<RoutePlace[]> {
  const url = new URL(`${backendOrigin()}/api/locations/catalog`);
  url.searchParams.set("q", hint.q);
  // Catalog categories are granular (`castle`, `palace`, `museum`, ...), while
  // onboarding goals use broad buckets (`culture`). Text search is safer here.
  url.searchParams.set("limit", String(Math.min(limit, 36)));
  url.searchParams.set("page", "1");

  try {
    const res = await fetch(url.toString(), { signal: AbortSignal.timeout(10000) });
    if (!res.ok) return [];
    const data = (await res.json()) as { items?: CatalogApiItem[] };
    return (data.items ?? []).map(catalogItemToRoutePlace);
  } catch {
    return [];
  }
}

function mergeRoutePlaces(primary: RoutePlace[], secondary: RoutePlace[]): RoutePlace[] {
  const seen = new Set<string>();
  const result: RoutePlace[] = [];
  for (const place of [...primary, ...secondary]) {
    if (seen.has(place.id)) continue;
    seen.add(place.id);
    result.push(place);
  }
  return result;
}

function deterministicAddCommand(
  candidates: RoutePlace[],
  body: RequestBody,
  hint: { label: string } | null
) {
  if (!hint) return null;
  const isEnglish = String(body.context?.language ?? "").startsWith("en");
  const t = (ru: string, en: string) => isEnglish ? en : ru;
  const current = new Set(body.currentRouteIds ?? []);
  const eligible = budgetAwareAttractions(
    candidates.filter((place) => !serviceKind(place) && !current.has(place.id)),
    body
  );
  const place = eligible[0];
  if (!place) {
    const suggestions = candidates
      .filter((candidate) => !current.has(candidate.id))
      .slice(0, 3)
      .map((candidate) => candidate.displayName ?? candidate.name)
      .filter(Boolean)
      .join(", ");
    return {
      reply: suggestions
        ? t(`Не добавила ${hint.label}: бюджет/маршрут не подходит. Можно попробовать: ${suggestions}.`, `Did not add ${hint.label}: budget/route mismatch. You can try: ${suggestions}.`)
        : t(`Не нашла подходящий ${hint.label} в каталоге. Попробуйте конкретное название.`, `Could not find a suitable ${hint.label} in the catalog. Try a specific name.`),
      command: { mode: "none", placeIds: [] } satisfies RouteCommand,
      recommendedPlaceIds: candidates.slice(0, 6).map((candidate) => candidate.id),
      places: candidates,
    };
  }

  return {
    reply: `Добавила ${place.displayName ?? place.name} в маршрут.`,
    command: { mode: "append", placeIds: [place.id] } satisfies RouteCommand,
    recommendedPlaceIds: candidates
      .filter((candidate) => candidate.id !== place.id)
      .slice(0, 6)
      .map((candidate) => candidate.id),
    places: candidates,
  };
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
      departureLat: body.context?.departureLat,
      departureLng: body.context?.departureLng,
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
      const name = place.names?.en || place.nameEn || place.displayName || place.name;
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
  const servicePlaces = places.filter((place) => serviceKind(place));
  const attractionPlaces = budgetAwareAttractions(places.filter((place) => !serviceKind(place)), body);
  const days = routeDays(body.context?.dateRange);
  // Для длинных туров (>5 дней) пропорционально больше остановок
  const maxStops = Math.min(Math.round(days * 1.2 + 2), 14);
  const { route, recommended } = orderPlacesFromDeparture(
    attractionPlaces,
    {
      lat: body.context?.departureLat,
      lng: body.context?.departureLng,
    },
    maxStops
  );
  const routeIds = route.map((place) => place.id);
  const recommendedIds = recommended.slice(0, 6).map((place) => place.id);

  return {
    reply: routeIds.length
      ? "Picked verified catalog places."
      : "No matching catalog places found.",
    command: {
      mode: routeIds.length ? "replace" : "none",
      placeIds: routeIds,
    } satisfies RouteCommand,
    recommendedPlaceIds: recommendedIds,
    servicePlaceIds: servicePlaces.slice(0, Math.max(4, routeDays(body.context?.dateRange) * 2)).map((place) => place.id),
    places,
  };
}

async function commandRoute(places: RoutePlace[], body: RequestBody) {
  const budgetEligibleIds = new Set([
    ...budgetAwareAttractions(places.filter((place) => !serviceKind(place)), body).map((place) => place.id),
    ...places.filter((place) => serviceKind(place) && budgetAllowsService(place, body)).map((place) => place.id),
  ]);
  const currentIds = new Set(body.currentRouteIds ?? []);
  const actionablePlaces = places.filter((place) => budgetEligibleIds.has(place.id) || currentIds.has(place.id));
  const allowed = new Set(actionablePlaces.map((place) => place.id));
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
- Hotel/restaurant points may be selected only when present in ALLOWED_ROUTE_PLACES.
- Never invent hotel or restaurant names, prices, ids, or coordinates.
- Treat the stated total budget and category allocations as hard limits. Prefer free/low-cost stops when limits are tight; never knowingly return a route whose known entry, food, stay, and transport estimates exceed them.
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
customGoal=${body.context?.customTripGoal ?? ""}
departure=${body.context?.departureCity ?? ""}
departureLat=${body.context?.departureLat ?? ""}
departureLng=${body.context?.departureLng ?? ""}
dates=${body.context?.dateRange ?? ""}
budgetMode=${body.context?.budgetMode ?? ""}
budget=${body.context?.budgetAmount ?? ""} ${body.context?.budgetCurrency ?? "BYN"}
budgetAllocation=${JSON.stringify(body.context?.budgetAllocation ?? {})}
language=${body.context?.language ?? "ru"}

ALLOWED_ROUTE_PLACES:
${routePlacePromptBlock(actionablePlaces)}`;

  const aiRes = await createChatCompletion({
    task: "route",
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
    servicePlaceIds: actionablePlaces.filter((place) => serviceKind(place) && budgetEligibleIds.has(place.id)).slice(0, 12).map((place) => place.id),
    recommendedPlaceIds: actionablePlaces
      .filter((place) => !serviceKind(place) && budgetEligibleIds.has(place.id))
      .map((place) => place.id)
      .filter((id) => !normalized.command.placeIds.includes(id))
      .slice(0, 6),
    places: actionablePlaces,
  };
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as RequestBody;
    const action = body.action === "command" ? "command" : "suggest";
    const hint = action === "command" ? commandSearchHint(body.message) : null;
    let places = await fetchRoutePlaces(body, action === "command" ? 60 : 24);
    let hintPlaces: RoutePlace[] = [];
    if (hint) {
      hintPlaces = await fetchCatalogPlacesByHint(hint, 18);
      places = mergeRoutePlaces(hintPlaces, places);
    }
    if (places.length === 0) {
      places = await fetchCatalogPlacesFallback(body, action === "command" ? 60 : 24);
    }

    if (action === "suggest") {
      return NextResponse.json(suggestRoute(places, body));
    }

    const result = await commandRoute(places, body);
    if (result.command.mode === "none") {
      const deterministic = deterministicAddCommand(hintPlaces.length ? hintPlaces : places, body, hint);
      if (deterministic) {
        return NextResponse.json(deterministic);
      }
    }
    return NextResponse.json(result);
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
