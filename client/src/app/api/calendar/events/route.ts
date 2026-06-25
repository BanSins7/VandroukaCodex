import { NextRequest, NextResponse } from "next/server";
import * as cheerio from "cheerio";

// ── Types ──────────────────────────────────────────────────────────────────

interface CalendarEvent {
  id: string;
  title: string;
  date: string;       // YYYY-MM-DD
  time?: string;
  description?: string;
  location: string;
  category: string;
  price?: string;
  image?: string;
  url: string;
  source: string;
  lastFetchedAt: string;
}

// ── Cache ──────────────────────────────────────────────────────────────────

let cachedEvents: CalendarEvent[] | null = null;
let cacheTimestamp = 0;
const CACHE_TTL_MS = 30 * 60 * 1000; // 30 min

// ── Fallback data generator ────────────────────────────────────────────────

function generateFallbackEvents(month?: number, year?: number): CalendarEvent[] {
  const now = new Date();
  const y = year ?? now.getFullYear();
  const m = month ?? now.getMonth() + 1;
  const pad = (d: number) => `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;

  const categories = ["Выставки", "Концерты", "Фестивали", "Театр", "Экскурсии", "Мастер-классы"];

  const templates: Array<{
    title: (d: number) => string;
    cat: string;
    loc: string;
  }> = [
    { title: (d) => `Выставка в Национальном художественном музее`, cat: "Выставки", loc: "Национальный художественный музей" },
    { title: (d) => `Концерт классической музыки`, cat: "Концерты", loc: "Филармония" },
    { title: (d) => `Городской фестиваль`, cat: "Фестивали", loc: "Верхний город" },
    { title: (d) => `Спектакль «Паўлінка»`, cat: "Театр", loc: "Национальный театр им. Купалы" },
    { title: (d) => `Экскурсия «Минск пешком»`, cat: "Экскурсии", loc: "Верхний город" },
    { title: (d) => `Jazz-вечер`, cat: "Концерты", loc: "Джаз-клуб" },
    { title: (d) => `Экспозиция современного искусства`, cat: "Выставки", loc: "Национальный художественный музей" },
    { title: (d) => `Гастро-фест`, cat: "Фестивали", loc: "Парк Горького" },
    { title: (d) => `Опера «Трубадур»`, cat: "Театр", loc: "Большой театр" },
    { title: (d) => `Мастер-класс по живописи`, cat: "Мастер-классы", loc: "Арт-студия" },
    { title: (d) => `Обзорная экскурсия по Минску`, cat: "Экскурсии", loc: "Верхний город" },
  ];

  const prices: Record<string, string[]> = {
    "Выставки": ["12 BYN", "10–20 BYN", ""],
    "Концерты": ["30–80 BYN", "40 BYN", "50 BYN"],
    "Фестивали": ["", "бесплатно", ""],
    "Театр": ["25–60 BYN", "35–100 BYN", "20–50 BYN"],
    "Экскурсии": ["15 BYN", "20 BYN", "бесплатно"],
    "Мастер-классы": ["30 BYN", "25 BYN", "35 BYN"],
  };

  const lastDay = new Date(y, m, 0).getDate();
  const events: CalendarEvent[] = [];

  templates.forEach((t, i) => {
    const day = ((i * 3 + 2) % lastDay) + 1;
    const catPrices = prices[t.cat] || [""];
    events.push({
      id: `fallback-${i}`,
      title: t.title(day),
      date: pad(day),
      time: "10:00–18:00",
      location: t.loc,
      category: t.cat,
      price: catPrices[i % catPrices.length],
      url: "https://minsktourism.by/en/events/",
      source: "minsktourism.by",
      lastFetchedAt: new Date().toISOString(),
    });
  });

  return events;
}

// ── minsktourism.by scraper ───────────────────────────────────────────────

async function scrapeMinskTourismEvents(): Promise<CalendarEvent[] | null> {
  try {
    const res = await fetch("https://minsktourism.by/en/events/", {
      headers: {
        "User-Agent": "Mozilla/5.0 (compatible; VandroukaBot/1.0; +https://vandrouka.by)",
        Accept: "text/html",
      },
      signal: AbortSignal.timeout(8000),
    });

    if (!res.ok) return null;

    const html = await res.text();
    const $ = cheerio.load(html);
    const events: CalendarEvent[] = [];

    // Try multiple selectors — the site uses Bitrix, structure varies
    const selectors = [
      ".events-item",
      ".event-card",
      ".news-list-item",
      ".events-issuance .item",
      "[data-event-id]",
      "article",
      ".event",
    ];

    let items = $(selectors.join(","));
    if (items.length === 0) {
      // Try looking for any list items in the events section
      items = $(".sections .events > div, .events-body > div, .event-wrap > div");
    }

    items.each((_, el) => {
      const $el = $(el);
      const title =
        $el.find(".title, h3, h4, .event-title, .name").first().text().trim() ||
        $el.attr("data-title") ||
        "";
      if (!title) return;

      const dateText =
        $el.find(".date, .day, time, [data-date]").first().attr("datetime") ||
        $el.find(".date, .day, time, [data-date]").first().text().trim() ||
        $el.attr("data-date") ||
        "";

      // Try to parse date from data-date attribute (format: DD.MM.YYYY)
      let date = "";
      if (dateText) {
        const ddMatch = dateText.match(/(\d{2})\.(\d{2})\.(\d{4})/);
        if (ddMatch) {
          date = `${ddMatch[3]}-${ddMatch[2]}-${ddMatch[1]}`;
        } else {
          // Try ISO format
          const isoMatch = dateText.match(/(\d{4}-\d{2}-\d{2})/);
          if (isoMatch) date = isoMatch[1];
        }
      }

      if (!date) return;

      const location =
        $el.find(".location, .place, .venue, .address").first().text().trim() ||
        $el.find("[data-location]").attr("data-location") ||
        "Минск";

      const category =
        $el.find(".category, .tag, .type, .genre").first().text().trim() ||
        $el.find("[data-category]").attr("data-category") ||
        "События";

      const price =
        $el.find(".price, .cost").first().text().trim() || undefined;

      const image =
        $el.find("img").first().attr("src") || undefined;

      const link =
        $el.find("a").first().attr("href") || "";

      const fullUrl = link.startsWith("http")
        ? link
        : link.startsWith("/")
          ? `https://minsktourism.by${link}`
          : "https://minsktourism.by/en/events/";

      const time = $el.find(".time, .schedule").first().text().trim() || undefined;

      events.push({
        id: `mt-${events.length}`,
        title,
        date,
        time,
        location,
        category,
        price,
        image,
        url: fullUrl,
        source: "minsktourism.by",
        lastFetchedAt: new Date().toISOString(),
      });
    });

    return events.length > 0 ? events : null;
  } catch {
    return null;
  }
}

// ── GET handler ────────────────────────────────────────────────────────────

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const month = searchParams.get("month");
  const year = searchParams.get("year");

  // Check cache
  if (cachedEvents && Date.now() - cacheTimestamp < CACHE_TTL_MS) {
    let filtered = cachedEvents;
    if (month) filtered = filtered.filter((e) => e.date.startsWith(`${year ?? new Date().getFullYear()}-${String(Number(month)).padStart(2, "0")}`));
    return NextResponse.json({ events: filtered, cached: true, source: cachedEvents[0]?.source ?? "cache" });
  }

  // Try scraping
  const scraped = await scrapeMinskTourismEvents();

  if (scraped && scraped.length > 0) {
    cachedEvents = scraped;
    cacheTimestamp = Date.now();
    let filtered = scraped;
    if (month) filtered = filtered.filter((e) => e.date.startsWith(`${year ?? new Date().getFullYear()}-${String(Number(month)).padStart(2, "0")}`));
    return NextResponse.json({ events: filtered, source: "minsktourism.by" });
  }

  // Fallback to generated data
  const y = year ? Number(year) : new Date().getFullYear();
  const m = month ? Number(month) : new Date().getMonth() + 1;
  const fallback = generateFallbackEvents(m, y);

  cachedEvents = fallback;
  cacheTimestamp = Date.now();

  return NextResponse.json({
    events: fallback,
    source: "fallback",
    note: "Could not fetch from minsktourism.by — showing approximate event data.",
  });
}
