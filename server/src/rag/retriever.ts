import { cacheWebChunk } from "./indexer.js";
import { bestScore, searchKnowledge } from "./search.js";
import { fetchTripContext } from "./tripContext.js";
import { retrieveRoutePlacesOnly } from "./routePlaces.js";
import { fetchTransportBetween, formatTransportContext } from "./transportContext.js";
import { query as dbQuery } from "../db.js";
import type { RagContextResult, RagHit } from "./types.js";
import { miniWebSearch, type WebSnippet } from "./webSearch.js";
import { isTavilyConfigured, tavilySearch } from "./tavilySearch.js";

const WEB_SCORE_THRESHOLD = Number(process.env.RAG_WEB_THRESHOLD ?? 0.35);

const FACTUAL_QUERY_PATTERN =
  /(сколько|цена|стоит|часы|работает|как доехать|билет|погода|открыт|вход|расписан|адрес|где наход)/i;

const FRESHNESS_QUERY_PATTERN =
  /(сейчас|сегодня|актуальн|последн(?:ий|яя|ие)|виз(?:а|ы|ов|овый)|въезд|выезд|границ|пункт\w*\s+пропуск|перел[её]т|авиарейс|рейс|расписан|билет|режим\s+работ|цена|стоимост|погода|currently|today|current|latest|visa|entry\s+requirements?|border|crossing|flight|schedule|ticket|opening\s+hours?|price|weather)/i;

const TRANSPORT_QUERY_PATTERN =
  /(поезд|автобус|маршрутк|электричк|доехать|добраться|как до|рейс|расписан|билет|transport|train|bus|расписание)/i;

// A generic transport/ETA question must stay on the local deterministic model.
// Provider timetable lookups are reserved for an explicit request for a real
// departure, ticket or schedule so Alesya never presents a timetable API result
// as the participant's own approximate travel plan.
const LIVE_SCHEDULE_INTENT_PATTERN =
  /(расписан|конкретн\w*\s+(?:поезд|автобус|рейс)|номер\s+поезд|номер\s+рейс|во\s+сколько\s+(?:отправ|ид[её]т)|билет|departure|schedule|timetable|ticket|specific\s+(?:train|bus|flight))/i;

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
  const blocks = hits.map((h, i) => {
    const catalogId = h.source === "location_catalog" && typeof h.metadata?.catalogId === "string"
      ? `\nID карточки: ${h.metadata.catalogId}`
      : "";
    return `[${label} ${i + 1}] ${h.title}${catalogId}\n${h.content}${h.metadata?.url ? `\nИсточник: ${h.metadata.url}` : ""}`;
  });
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

const PLACE_RECOMMENDATION_PATTERN =
  /(куда\s+(?:сход|поех|съезд)|что\s+посмотреть|посовет|порекоменду|рекомендуй|интересн(?:ое|ые)\s+мест|места\s+(?:рядом|для|в)|локаци|добав(?:ь|ить).*маршрут|постав(?:ь|ить).*точк|where\s+to\s+go|recommend.*place|places\s+to\s+visit)/i;

function shouldWebSearch(kbHits: RagHit[], query: string): boolean {
  const q = query.toLowerCase().trim();
  if (/^(привет|здравств|добрый|спасибо|ок|да|нет)\b/.test(q)) return false;

  // Time-sensitive facts must be refreshed even when an internal hit exists: an
  // old hit can be highly relevant and still be stale. The answer prompt still
  // forbids turning web-only names into new POI recommendations.
  if (FRESHNESS_QUERY_PATTERN.test(q)) return true;

  // Generic POI recommendations come from confirmed BELTRIP places only.
  if (PLACE_RECOMMENDATION_PATTERN.test(q)) return false;

  // Generic accommodation web search is too noisy for chat widgets:
  // Wikipedia/DDG often returns unrelated Belarus pages (politics/history) and
  // the model may present them as hotel sources. Hotel availability/prices must
  // come from dedicated booking/provider data, not broad web snippets.
  if (ACCOMMODATION_QUERY_PATTERN.test(q)) return false;

  // Web is a fallback, not the default source. A sufficiently relevant internal
  // catalog/knowledge hit wins even for factual wording; web is used only when
  // internal grounding is weak or absent.
  if (bestScore(kbHits) >= WEB_SCORE_THRESHOLD) return false;

  if (FACTUAL_QUERY_PATTERN.test(q)) return true;
  if (POI_TYPE_HINT_PATTERN.test(q)) return true;

  return q.length >= 12 && /(где|когда|сколько|как|что|какой)/.test(q);
}

async function catalogPlaceHits(query: string): Promise<RagHit[]> {
  try {
    const places = await retrieveRoutePlacesOnly(query, { limit: 4 });
    return places.map((p, i) => ({
      id: `catalog:${p.id}`,
      source: "location_catalog" as const,
      title: p.displayName ?? p.name,
      content: [
        p.description,
        p.city,
        p.category,
        p.workingHours ? `Режим работы: ${p.workingHours}` : null,
        p.price ? `Стоимость: ${p.price}` : null,
      ].filter(Boolean).join(" · ").slice(0, 700),
      // Route-place search has its own relevance score. Preserve that signal so
      // the generic top-rated fallback (score≈0.1) cannot falsely suppress web.
      score: Math.max(0.03, Math.min(0.9, Number(p.score ?? 0) / 2)) - i * 0.01,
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
  options?: { tripId?: string; allowLiveTransport?: boolean; forceWebSearch?: boolean; currentUserId?: string }
): Promise<RagContextResult> {
  const [hits, catalogHits] = await Promise.all([
    searchKnowledge(query),
    catalogPlaceHits(query),
  ]);

  let webUsed = false;
  let allHits = dedupeHits([...catalogHits, ...hits], 12);

  // Web is normally the last fallback. For time-sensitive questions the caller
  // may force a refresh even when internal retrieval already found a good hit.
  if (options?.forceWebSearch === true || shouldWebSearch([...catalogHits, ...hits], query)) {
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

    }
  }

  const tripBlock = options?.tripId ? await fetchTripContext(options.tripId, { currentUserId: options.currentUserId }) : null;

  let transportBlock = "";
  if (
    options?.allowLiveTransport !== false &&
    TRANSPORT_QUERY_PATTERN.test(query) &&
    LIVE_SCHEDULE_INTENT_PATTERN.test(query) &&
    options?.tripId
  ) {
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
    sections.push(`=== Справочная база BELTRIP ===\n${kbBlock}`);
  }

  const catalogBlock = formatHits(
    allHits.filter((h) => h.source === "location_catalog"),
    "Каталог мест"
  );
  if (catalogBlock) {
    sections.push(`=== Места из каталога BELTRIP ===\n${catalogBlock}`);
  }

  const webBlock = formatHits(allHits.filter((h) => h.source === "web_cache"), "Поиск");
  if (webBlock) {
    sections.push(`=== Дополнительная информация из поиска ===\n${webBlock}`);
  }

  if (!sections.length && !webUsed) {
    sections.push(
      "=== Важно ===\nПодтверждённых фактов недостаточно. Не придумывай цены, часы работы, географию или расписания."
    );
  }

  const context =
    sections.length > 0
      ? sections.join("\n\n")
      : "Подтверждённых материалов недостаточно. Не выдумывай факты; сообщи об этом естественно, не раскрывая внутреннюю механику источников.";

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

export const RAG_SYSTEM_INSTRUCTIONS = `Правила использования материалов:
- Новые именованные туристические рекомендации бери только из подтверждённых мест BELTRIP, уже присутствующих в предоставленном контексте.
- Веб и справочные материалы допустимы для фактов и актуальных деталей, но не как источник новых POI-рекомендаций.
- Если конкретный объект не подтверждён, не рекомендуй его. Никогда не объясняй это пользователю словами «нет в каталоге», «нет в базе» или аналогичными; скажи нейтрально, что не удалось подтвердить такую информацию.
- Не выдумывай цены, часы работы, географию и факты.
- Если данных недостаточно даже после fallback-поиска — сообщи только о нехватке подтверждённой информации. Уточняющий вопрос допустим лишь при реальной неоднозначности запроса.
- Не упоминай «RAG», «базу данных», «каталог», «pipeline», «retrieval» или внутреннюю механику поиска — говори естественно, как гид.
- Цены указывай в BYN, если в контексте не указано иное.`;
