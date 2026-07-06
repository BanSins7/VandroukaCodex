import { miniWebSearch, type WebSnippet } from "./webSearch.js";
import { isTavilyConfigured, tavilySearch } from "./tavilySearch.js";

export type LiveServiceKind =
  | "hotel"
  | "restaurant"
  | "cafe"
  | "gas"
  | "pharmacy"
  | "transport"
  | "attraction"
  | "service";

export type LiveServiceResult = {
  title: string;
  snippet: string;
  url?: string;
  source: string;
  query: string;
};

const KIND_TERMS: Record<LiveServiceKind, string> = {
  hotel: "отель гостиница жильё цены",
  restaurant: "ресторан кафе меню цены",
  cafe: "кафе еда цены",
  gas: "АЗС заправка топливо",
  pharmacy: "аптека",
  transport: "расписание поезд автобус билеты",
  attraction: "достопримечательность часы билеты",
  service: "сервисы рядом",
};

function normalizeSnippet(snippet: WebSnippet, query: string): LiveServiceResult {
  return {
    title: snippet.title,
    snippet: snippet.content.slice(0, 260),
    url: snippet.url,
    source: snippet.source,
    query,
  };
}

function dedupe(items: LiveServiceResult[], limit: number): LiveServiceResult[] {
  const seen = new Set<string>();
  const out: LiveServiceResult[] = [];
  for (const item of items) {
    const key = (item.url || item.title).toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(item);
    if (out.length >= limit) break;
  }
  return out;
}

export async function searchLiveServices(params: {
  kind: LiveServiceKind;
  routeStops: string[];
  userQuery?: string;
  limit?: number;
}): Promise<LiveServiceResult[]> {
  const limit = Math.max(1, Math.min(params.limit ?? 8, 12));
  const stops = params.routeStops.map((s) => s.trim()).filter(Boolean).slice(0, 6);
  const routeText = stops.length > 1 ? stops.join(" → ") : stops[0] ?? "Беларусь";
  const kindTerms = KIND_TERMS[params.kind] ?? KIND_TERMS.service;
  const baseQuery = [kindTerms, params.userQuery, "по маршруту", routeText, "Беларусь"]
    .filter(Boolean)
    .join(" ");

  let snippets: WebSnippet[] = [];
  if (isTavilyConfigured()) {
    snippets = await tavilySearch(baseQuery);
  }
  if (snippets.length < limit) {
    snippets.push(...await miniWebSearch(baseQuery));
  }

  return dedupe(snippets.map((snippet) => normalizeSnippet(snippet, baseQuery)), limit);
}
