import * as cheerio from "cheerio";
import { ServerEvent } from "./eventTypes";

const UA =
  "Mozilla/5.0 (compatible; VandroukaBot/1.0; +https://vandrouka.by)";
const BASE = "https://minsktourism.by";

function formatDate(d: Date): string {
  const dd = String(d.getDate()).padStart(2, "0");
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const yyyy = d.getFullYear();
  return `${dd}.${mm}.${yyyy}`;
}

function getMonthFromName(name: string): number {
  const ru: Record<string, number> = {
    января: 0, февраля: 1, марта: 2, апреля: 3, мая: 4, июня: 5,
    июля: 6, августа: 7, сентября: 8, октября: 9, ноября: 10, декабря: 11,
    январь: 0, февраль: 1, март: 2, апрель: 3, май: 4, июнь: 5,
    июль: 6, август: 7, сентябрь: 8, октябрь: 9, ноябрь: 10, декабрь: 11,
  };
  const be: Record<string, number> = {
    студзеня: 0, лютага: 1, сакавiка: 2, красавiка: 3, мая: 4, чэрвеня: 5,
    лiпеня: 6, жнiўня: 7, верасня: 8, кастрычнiка: 9, лiстапада: 10, снежня: 11,
  };
  const en: Record<string, number> = {
    january: 0, february: 1, march: 2, april: 3, may: 4, june: 5,
    july: 6, august: 7, september: 8, october: 9, november: 10, december: 11,
  };
  const lower = name.toLowerCase().trim();
  return ru[lower] ?? be[lower] ?? en[lower] ?? 0;
}

function parseDateRange(text: string): { dateStart: string; dateEnd?: string } {
  // Format: "09 окт - 26 авг" or "25 июнь" or "01.06.2026"
  const isoMatch = text.match(/(\d{4}-\d{2}-\d{2})/);
  if (isoMatch) return { dateStart: isoMatch[1] };

  const ddMMyyyy = text.match(/(\d{2})\.(\d{2})\.(\d{4})/);
  if (ddMMyyyy) {
    return { dateStart: `${ddMMyyyy[3]}-${ddMMyyyy[2]}-${ddMMyyyy[1]}` };
  }

  // Try "09 окт - 26 авг" or "09 октября - 26 августа"
  const rangeMatch = text.match(/(\d{1,2})\s+([а-яёa-z]+)\s*[-–—]\s*(\d{1,2})\s+([а-яёa-z]+)/i);
  if (rangeMatch) {
    const startDay = parseInt(rangeMatch[1], 10);
    const startMonth = getMonthFromName(rangeMatch[2]);
    const endDay = parseInt(rangeMatch[3], 10);
    const endMonth = getMonthFromName(rangeMatch[4]);
    const now = new Date();
    let startYear = now.getFullYear();
    let endYear = now.getFullYear();
    // If end month is earlier than start month, event spans new year
    if (endMonth < startMonth) endYear += 1;
    const dateStart = `${startYear}-${String(startMonth + 1).padStart(2, "0")}-${String(startDay).padStart(2, "0")}`;
    const dateEnd = `${endYear}-${String(endMonth + 1).padStart(2, "0")}-${String(endDay).padStart(2, "0")}`;
    return { dateStart, dateEnd };
  }

  // Try single date like "25 июнь"
  const singleMatch = text.match(/(\d{1,2})\s+([а-яёa-z]+)/i);
  if (singleMatch) {
    const day = parseInt(singleMatch[1], 10);
    const month = getMonthFromName(singleMatch[2]);
    const year = new Date().getFullYear();
    return { dateStart: `${year}-${String(month + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}` };
  }

  return { dateStart: "" };
}

function mapCategoryFromUrl(url: string): string {
  if (url.includes("/kontserty/")) return "concert";
  if (url.includes("/festivali-i-yarmarki/")) return "festival";
  if (url.includes("/vystavki/")) return "exhibition";
  if (url.includes("/spektakli-i-performansy/")) return "concert";
  if (url.includes("/excursions/")) return "excursion";
  if (url.includes("/masterclasses/")) return "educational";
  if (url.includes("/sportivnye-sobytiya/")) return "sport";
  if (url.includes("/konferentsii/")) return "educational";
  if (url.includes("/vecherinki/")) return "event";
  if (url.includes("/drugoe/")) return "event";
  return "event";
}

async function fetchEventsPage(dateFrom?: string, dateTo?: string): Promise<string | null> {
  const url = new URL(`${BASE}/events/`);
  if (dateFrom) url.searchParams.set("date_from", dateFrom);
  if (dateTo) url.searchParams.set("date_to", dateTo);

  const res = await fetch(url.toString(), {
    headers: { "User-Agent": UA, Accept: "text/html" },
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) return null;
  return res.text();
}

function parseMinskTourism(html: string): ServerEvent[] {
  const $ = cheerio.load(html);
  const events: ServerEvent[] = [];
  const now = new Date().toISOString();

  const items = $(".events .info_object");

  items.each((_idx: number, el: any) => {
    const $el = $(el);
    const title = $el.find(".name a").first().text().trim();
    if (!title || title.length < 3) return;

    const dateText = $el.find(".date span").last().text().trim();
    const { dateStart, dateEnd } = parseDateRange(dateText);
    if (!dateStart) return;

    // Filter: only future/current events (allow 1 day in past)
    const eventDate = new Date(dateStart);
    if (eventDate < new Date(Date.now() - 86400000 * 2)) return;

    const link = $el.find(".name a").first().attr("href") || "";
    let fullUrl = BASE + "/events/";
    if (link) {
      if (link.startsWith("http")) fullUrl = link;
      else if (link.startsWith("/")) fullUrl = BASE + link;
      else fullUrl = BASE + "/" + link;
    }

    const imageSrc = $el.find(".info_object_img img").first().attr("src");
    const location = $el.find(".distance span").first().text().trim() || "Minsk";
    const category = mapCategoryFromUrl(link);

    events.push({
      id: `mt-${Buffer.from(title + dateStart).toString("hex").slice(0, 20)}`,
      source: "minsktourism",
      sourceUrl: fullUrl,
      title,
      category,
      imageUrl: imageSrc?.startsWith("//") ? `https:${imageSrc}` : imageSrc,
      dateStart,
      dateEnd,
      locationName: location,
      city: "Minsk",
      externalUrl: fullUrl,
      lastFetchedAt: now,
    });
  });

  return events;
}

export async function fetchMinskTourismEvents(): Promise<ServerEvent[]> {
  try {
    const now = new Date();
    const from = formatDate(now);
    const to = formatDate(new Date(now.getFullYear(), now.getMonth() + 3, now.getDate()));
    const html = await fetchEventsPage(from, to);
    if (!html) return [];
    return parseMinskTourism(html);
  } catch {
    return [];
  }
}

export async function fetchMinskTourismRu(): Promise<ServerEvent[]> {
  // The main /events/ page already returns Russian content; no separate endpoint needed
  return fetchMinskTourismEvents();
}
