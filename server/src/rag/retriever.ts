import { cacheWebChunk } from "./indexer.js";
import { bestScore, searchKnowledge } from "./search.js";
import { fetchTripContext } from "./tripContext.js";
import { retrieveRoutePlacesOnly } from "./routePlaces.js";
import { fetchTransportBetween, formatTransportContext } from "./transportContext.js";
import { query as dbQuery } from "../db.js";
import type { RagContextResult, RagHit } from "./types.js";
import { miniWebSearch, type WebSnippet } from "./webSearch.js";
import { isTavilyConfigured, tavilySearch } from "./tavilySearch.js";
import { enrichCatalogFromSnippets } from "./poiEnrichment.js";

const WEB_SCORE_THRESHOLD = Number(process.env.RAG_WEB_THRESHOLD ?? 0.35);

const FACTUAL_QUERY_PATTERN =
  /(сколько|цена|стоит|часы|работает|как доехать|билет|погода|открыт|вход|расписан|адрес|где наход)/i;

const TRANSPORT_QUERY_PATTERN =
  /(поезд|автобус|маршрутк|электричк|доехать|добраться|как до|рейс|расписан|билет|transport|train|bus|расписание)/i;

const ACCOMMODATION_QUERY_PATTERN =
  /(отел|hotel|гостиниц|hostel|хостел|ночев|жиль|номер|проживан|апартамент|квартир|санатор|spa|спа\b)/i;

const UNSAFE_WEB_RESULT_PATTERN =
  /протест|политик|выбор|войн|новост|news|facebook\.com|instagram\.com|tiktok\.com/i;

function safeWebSnippets(snippets: WebSnippet[]): WebSnippet[] {
  return snippets.filter((snippet) => {
    const blob = `${snippet.title} ${snippet.content} ${snippet.url ?? ""}`;
    return Boolean(snippet.title?.trim() && snippet.url?.startsWith("http") && !UNSAFE_WEB_RESULT_PATTERN.test(blob));
  });
}

function formatHits(hits: RagHit[], label: string): string {
  if (!hits.length) return "";
  const blocks = hits.map(
    (h, i) =>
      `[${label} ${i + 1}] ${h.title}\n${h.content}${h.metadata?.url ? `\nИсточник: ${h.metadata.url}` : ""}`
  );
  return blocks.join("\n\n");
}

function canonicalHitKey(hit: RagHit): string {
  if (hit.source === "location_catalog") {
    const catalogId = typeof hit.metadata?.catalogId === "string" ? hit.metadata.catalogId : null;
    if (catalogId) return `catalog:${catalogId}`;
    if (hit.id.startsWith("loc:")) return `catalog:${hit.id.slice(4)}`;
    if (hit.id.startsWith("catalog:")) return hit.id;
    if (hit.id.startsWith("catalog-ai:")) return `catalog:${hit.id.slice("catalog-ai:".length)}`;
  }
  const url = typeof hit.metadata?.url === "string" ? hit.metadata.url : null;
  return url ? `${hit.source}:${url}` : `${hit.source}:${hit.id}`;
}

function dedupeHits(hits: RagHit[], limit = 12): RagHit[] {
  const byKey = new Map<string, RagHit>();
  for (const hit of hits) {
    const key = canonicalHitKey(hit);
    const current = byKey.get(key);
    if (!current) {
      byKey.set(key, hit);
      continue;
    }
    const preferred = hit.content.length > current.content.length
      ? hit
      : hit.content.length < current.content.length
        ? current
        : hit.score > current.score ? hit : current;
    const secondary = preferred === hit ? current : hit;
    byKey.set(key, {
      ...preferred,
      score: Math.max(preferred.score, secondary.score),
      metadata: { ...(secondary.metadata ?? {}), ...(preferred.metadata ?? {}) },
    });
  }
  return [...byKey.values()].sort((a, b) => b.score - a.score).slice(0, limit);
}

const POI_TYPE_HINT_PATTERN =
  /(ресторан|restaurant|кафе|cafe|усадьб|агроусадьб|музей|museum|парк|park|замок|castle|дворец|palace)/i;

function shouldWebSearch(kbHits: RagHit[], query: string): boolean {
  const q = query.toLowerCase().trim();
  if (/^(привет|здравств|добрый|спасибо|ок|да|нет)\b/.test(q)) return false;

  // Generic accommodation web search is too noisy for chat widgets:
  // Wikipedia/DDG often returns unrelated Belarus pages (politics/history) and
  // the model may present them as hotel sources. Hotel availability/prices must
  // come from dedicated booking/provider data, not broad web snippets.
  if (ACCOMMODATION_QUERY_PATTERN.test(q)) return false;

  if (FACTUAL_QUERY_PATTERN.test(q)) return true;
  // POI type hints (отель/ресторан/музей etc.) — KB rarely has these specifically.
  if (POI_TYPE_HINT_PATTERN.test(q)) return true;

  if (bestScore(kbHits) >= WEB_SCORE_THRESHOLD) return false;

  return q.length >= 8 || /(где|когда|сколько|как|что|какой)/.test(q);
}

async function catalogPlaceHits(query: string): Promise<RagHit[]> {
  try {
    const places = await retrieveRoutePlacesOnly(query, { limit: 4 });
    return places.map((p, i) => ({
      id: `catalog:${p.id}`,
      source: "location_catalog" as const,
      title: p.displayName ?? p.name,
      content: [p.description, p.city, p.category].filter(Boolean).join(" · ").slice(0, 600),
      score: 0.5 - i * 0.05,
      metadata: {
        url: undefined,
        catalogId: p.id,
        coordinates: p.coordinates,
      },
    }));
  } catch {
    return [];
  }
}

export async function retrieveRagContext(
  query: string,
  options?: { tripId?: string }
): Promise<RagContextResult> {
  const [hits, catalogHits] = await Promise.all([
    searchKnowledge(query),
    catalogPlaceHits(query),
  ]);

  let webUsed = false;
  let allHits = dedupeHits([...catalogHits, ...hits], 12);

  // Pass ONLY KB hits to shouldWebSearch — catalog hits carry a synthetic 0.5 score
  // that would otherwise mask real web-search needs (e.g. specific hotel names).
  if (shouldWebSearch(hits, query)) {
    // Tavily first (better for POI enrichment), then fallback to free sources in parallel.
    let webSnippets: WebSnippet[] = [];
    if (isTavilyConfigured()) {
      webSnippets = await tavilySearch(query);
    }
    if (webSnippets.length < 3) {
      const fallback = await miniWebSearch(query);
      // Dedup by URL/title; Tavily-first order preserved.
      const seen = new Set<string>(webSnippets.map((s) => s.url ?? s.title));
      for (const s of fallback) {
        const key = s.url ?? s.title;
        if (!seen.has(key)) {
          seen.add(key);
          webSnippets.push(s);
        }
      }
      webSnippets = webSnippets.slice(0, 8);
    }

    webSnippets = safeWebSnippets(webSnippets);

    if (webSnippets.length) {
      webUsed = true;
      const webHits: RagHit[] = webSnippets.map((s, i) => ({
        id: `web-live:${i}`,
        source: "web_cache",
        title: s.title,
        content: s.content,
        score: 0.48 - i * 0.05,
        metadata: { url: s.url, webSource: s.source },
      }));
      allHits = dedupeHits([...webHits, ...allHits], 10);

      // AI catalog enrichment: validate + write new Belarus POIs to location_catalog.
      // Triggers when Tavily is configured (paid path; user explicitly opted in).
      // Validator pipeline filters out non-Belarus / low-confidence / single-source candidates,
      // so over-triggering here is bounded by validation cost (LLM only) rather than DB pollution.
      if (isTavilyConfigured()) {
        const inserted = await enrichCatalogFromSnippets(query, webSnippets);
        if (inserted.length) {
          const enrichedHits: RagHit[] = inserted.map((p, i) => ({
            id: `catalog-ai:${p.id}`,
            source: "location_catalog" as const,
            title: p.name,
            content: [p.description, p.city, p.category].filter(Boolean).join(" · ").slice(0, 600),
            score: 0.55 - i * 0.05,
            metadata: {
              url: p.sources[0],
              catalogId: p.id,
              coordinates: [p.lat, p.lng] as [number, number],
              aiEnriched: true,
            },
          }));
          allHits = dedupeHits([...enrichedHits, ...allHits], 12);
        }
      }
    }
  }

  const tripBlock = options?.tripId ? await fetchTripContext(options.tripId) : null;

  let transportBlock = "";
  if (TRANSPORT_QUERY_PATTERN.test(query) && options?.tripId) {
    const stops = await dbQuery<{ name: string }>(
      `SELECT rs.name FROM route_stops rs
       WHERE rs.trip_id = $1 ORDER BY rs.day, rs.position LIMIT 8`,
      [options.tripId]
    );
    if (stops.length >= 2) {
      const legs = [];
      for (let i = 0; i < stops.length - 1; i++) {
        const fromCity = stops[i]?.name;
        const toCity = stops[i + 1]?.name;
        if (fromCity && toCity && fromCity !== toCity) {
          const leg = await fetchTransportBetween(fromCity, toCity);
          if (leg) legs.push(leg);
        }
      }
      transportBlock = formatTransportContext(legs);
    }
  }

  const sections: string[] = [];

  if (tripBlock) {
    sections.push(`=== Контекст текущей поездки ===\n${tripBlock}`);
  }

  if (transportBlock) {
    sections.push(transportBlock);
  }

  const kbBlock = formatHits(
    allHits.filter((h) => h.source !== "web_cache" && h.source !== "location_catalog"),
    "База знаний"
  );
  if (kbBlock) {
    sections.push(`=== Справочная база Vandrouka ===\n${kbBlock}`);
  }

  const catalogBlock = formatHits(
    allHits.filter((h) => h.source === "location_catalog"),
    "Каталог мест"
  );
  if (catalogBlock) {
    sections.push(`=== Места из каталога Vandrouka ===\n${catalogBlock}`);
  }

  const webBlock = formatHits(allHits.filter((h) => h.source === "web_cache"), "Поиск");
  if (webBlock) {
    sections.push(`=== Дополнительная информация из поиска ===\n${webBlock}`);
  }

  if (!sections.length && !webUsed) {
    sections.push(
      "=== Важно ===\nФактов в базе нет. Не придумывай цены, часы работы и расписания — честно скажи, что данных нет."
    );
  }

  const context =
    sections.length > 0
      ? sections.join("\n\n")
      : "Релевантных материалов в базе не найдено. Не выдумывай факты — честно скажи, что данных нет, и задай 1 уточняющий вопрос.";

  // Cache web snippets for future queries (async, non-blocking)
  if (webUsed) {
    const webSnippets = allHits.filter((h) => h.source === "web_cache");
    void Promise.all(
      webSnippets.map((h) =>
        cacheWebChunk(query, h.title, h.content, h.metadata?.url as string | undefined)
      )
    ).catch(() => undefined);
  }

  return {
    context,
    hits: allHits,
    webUsed,
    tripContextUsed: Boolean(tripBlock),
  };
}

export const RAG_SYSTEM_INSTRUCTIONS = `Правила использования базы знаний:
- Ниже может быть блок «Справочная база Vandrouka» и/или «Дополнительная информация из поиска» — это проверенный контекст для ответа.
- Опирайся на эти материалы в первую очередь; не выдумывай цены, часы работы и факты, если их нет в контексте.
- Если данных недостаточно — честно скажи и задай 1 уточняющий вопрос.
- Не упоминай «RAG», «базу данных» или «поиск» — говори естественно, как гид.
- Цены указывай в BYN, если в контексте не указано иное.`;
