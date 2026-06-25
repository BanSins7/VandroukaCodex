import { ServerEvent, EventsQuery, EventsApiResponse, EVENT_CATEGORIES } from "./eventTypes";
import { fetchMinskTourismEvents, fetchMinskTourismRu } from "./minsktourismSource";
import { fetchTicketmasterEvents } from "./ticketmasterSource";
import { fetchPredictHqEvents } from "./predicthqSource";
import { getFromCache, getCacheKey, setCache } from "./eventCache";

// ── Deduplication ──────────────────────────────────────────────────────────

function normalizeTitle(title: string): string {
  return title.toLowerCase().trim().replace(/[^\w\s]/g, "").replace(/\s+/g, " ");
}

function deduplicate(events: ServerEvent[]): ServerEvent[] {
  const seen = new Map<string, ServerEvent>();
  for (const ev of events) {
    const key = `${normalizeTitle(ev.title)}|${ev.dateStart}|${(ev.locationName || "").toLowerCase()}`;
    const existing = seen.get(key);
    if (!existing) {
      seen.set(key, ev);
    } else {
      // Keep the one from higher-priority source
      const priority: Record<string, number> = {
        minsktourism: 1,
        ticketmaster: 2,
        predicthq: 3,
      };
      if ((priority[ev.source] ?? 0) > (priority[existing.source] ?? 0)) {
        seen.set(key, ev);
      }
    }
  }
  return [...seen.values()];
}

// ── Category mapping ───────────────────────────────────────────────────────

function normalizeCategory(cat: string): (typeof EVENT_CATEGORIES)[number] {
  const lower = cat.toLowerCase();
  if (lower.includes("concert") || lower.includes("music") || lower.includes("концерт") || lower.includes("музык")) return "concert";
  if (lower.includes("festival") || lower.includes("фестивал") || lower.includes("фест")) return "festival";
  if (lower.includes("exhibition") || lower.includes("выставка") || lower.includes("экспозици") || lower.includes("арт")) return "exhibition";
  if (lower.includes("theatre") || lower.includes("theater") || lower.includes("театр") || lower.includes("спектакл")) return "concert";
  if (lower.includes("excursion") || lower.includes("экскурс") || lower.includes("тур") || lower.includes("прогулк")) return "excursion";
  if (lower.includes("kids") || lower.includes("детск") || lower.includes("семей") || lower.includes("family")) return "kids";
  if (lower.includes("sport") || lower.includes("спорт") || lower.includes("футбол") || lower.includes("хокке")) return "sport";
  if (lower.includes("gastronomic") || lower.includes("гастро") || lower.includes("еда") || lower.includes("food") || lower.includes("кухн")) return "gastronomic";
  if (lower.includes("educational") || lower.includes("образовател") || lower.includes("учебн") || lower.includes("education") || lower.includes("лекци")) return "educational";
  if (lower.includes("historical") || lower.includes("историч") || lower.includes("heritage") || lower.includes("замк") || lower.includes(" castle")) return "historical-cultural";
  if (lower.includes("ecological") || lower.includes("экол") || lower.includes("nature") || lower.includes("природ") || lower.includes("парк")) return "ecological";
  if (lower.includes("religious") || lower.includes("религи") || lower.includes("church") || lower.includes("церков") || lower.includes("храм")) return "religious";
  if (lower.includes("active") || lower.includes("активн")) return "active";
  if (lower.includes("event") || lower.includes("событи") || lower.includes("мероприяти")) return "event";
  return "event";
}

// ── Aggregation ────────────────────────────────────────────────────────────

export async function aggregateEvents(query: EventsQuery): Promise<EventsApiResponse> {
  const cacheKey = getCacheKey({
    city: query.city,
    month: query.month,
    dateFrom: query.dateFrom,
    dateTo: query.dateTo,
    category: query.category,
    lang: query.lang,
  });

  // Check cache first
  const cached = getFromCache<EventsApiResponse>(cacheKey);
  if (cached) {
    return { ...cached, cached: true };
  }

  const allEvents: ServerEvent[] = [];
  const sourcesUsed: string[] = [];
  const sourceErrors: string[] = [];

  // Source 1: Minsk Tourism (RU first since we have better data)
  if (query.city === "Minsk" || !query.city) {
    try {
      const ru = await fetchMinskTourismRu();
      if (ru.length > 0) {
        allEvents.push(...ru);
        sourcesUsed.push("minsktourism.by (ru)");
      } else {
        const en = await fetchMinskTourismEvents();
        if (en.length > 0) {
          allEvents.push(...en);
          sourcesUsed.push("minsktourism.by (en)");
        }
      }
    } catch (err) {
      sourceErrors.push("minsktourism.by");
      console.error("[events] minsktourism error:", err);
    }
  }

  // Source 2: Ticketmaster
  try {
    const tm = await fetchTicketmasterEvents(query.city || "Minsk");
    if (tm.length > 0) {
      allEvents.push(...tm);
      sourcesUsed.push("ticketmaster");
    }
  } catch (err) {
    sourceErrors.push("ticketmaster");
    console.error("[events] ticketmaster error:", err);
  }

  // Source 3: PredictHQ (optional)
  try {
    const phq = await fetchPredictHqEvents(query.city || "Minsk");
    if (phq.length > 0) {
      allEvents.push(...phq);
      sourcesUsed.push("predicthq");
    }
  } catch (err) {
    sourceErrors.push("predicthq");
    console.error("[events] predicthq error:", err);
  }

  // Normalize categories
  for (const ev of allEvents) {
    ev.category = normalizeCategory(ev.category);
  }

  // Deduplicate
  let events = deduplicate(allEvents);

  // Filter by month
  if (query.month) {
    events = events.filter((e) => e.dateStart.startsWith(query.month!));
  }

  // Filter by date range
  if (query.dateFrom) {
    events = events.filter((e) => e.dateStart >= query.dateFrom!);
  }
  if (query.dateTo) {
    events = events.filter((e) => e.dateStart <= query.dateTo!);
  }

  // Filter by category
  if (query.category) {
    events = events.filter((e) => e.category === query.category);
  }

  // Sort by date
  events.sort((a, b) => a.dateStart.localeCompare(b.dateStart));

  let note: string | undefined;
  if (sourcesUsed.length === 0) {
    note = sourceErrors.length > 0
      ? `External sources temporarily unavailable (${sourceErrors.join(", ")}). Showing no events.`
      : "No external sources available. Showing no events.";
  }

  const response: EventsApiResponse = {
    events,
    source: sourcesUsed.length > 0 ? sourcesUsed.join(", ") : "none",
    note,
  };

  // Cache the result
  setCache(cacheKey, response);

  return response;
}
