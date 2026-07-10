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

const UNSAFE_RESULT_RE = /протест|политик|выбор|войн|новост|news|wikipedia\.org|facebook\.com|instagram\.com|tiktok\.com/i;

function isUsefulResult(item: LiveServiceResult, kind: LiveServiceKind): boolean {
  if (!item.url || !/^https?:\/\//i.test(item.url)) return false;
  const blob = `${item.title} ${item.snippet} ${item.url}`;
  if (UNSAFE_RESULT_RE.test(blob)) return false;
  const terms: Record<LiveServiceKind, RegExp> = {
    hotel: /отел|гостиниц|хостел|апартамент|усадьб|hotel|hostel|booking/i,
    restaurant: /ресторан|кафе|еда|кухн|меню|restaurant|cafe|food/i,
    cafe: /кафе|кофе|еда|меню|cafe|coffee/i,
    gas: /азс|заправ|топлив|fuel|gas|petrol/i,
    pharmacy: /аптек|лекар|pharmacy/i,
    transport: /поезд|автобус|билет|расписан|вокзал|train|bus|flight|transport/i,
    attraction: /музей|замок|парк|усадьб|достопримеч|museum|castle|park|attraction/i,
    service: /сервис|услуг|service/i,
  };
  return terms[kind].test(blob);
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
  const stops = params.routeStops.map((s) => s.trim()).filter(Boolean).slice(0, 8);
  const kindTerms = KIND_TERMS[params.kind] ?? KIND_TERMS.service;
  const anchors = stops.length
    ? Array.from(new Set([stops[0], stops[Math.floor(stops.length / 2)], stops[stops.length - 1]].filter(Boolean)))
    : ["Беларусь"];
  const queries = anchors.map((anchor) => [kindTerms, params.userQuery, "рядом", anchor, "Беларусь"]
    .filter(Boolean)
    .join(" "));

  const batches = await Promise.all(queries.map(async (query) => {
    let snippets: WebSnippet[] = [];
    if (isTavilyConfigured()) snippets = await tavilySearch(query);
    if (snippets.length < Math.ceil(limit / queries.length)) snippets.push(...await miniWebSearch(query));
    return snippets.map((snippet) => normalizeSnippet(snippet, query));
  }));

  return dedupe(batches.flat().filter((item) => isUsefulResult(item, params.kind)), limit);
}
