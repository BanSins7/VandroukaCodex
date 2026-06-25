import * as cheerio from "cheerio";
import type { Element } from "domhandler";
import { ServerEvent } from "./eventTypes";

const UA =
  "Mozilla/5.0 (compatible; VandroukaBot/1.0; +https://vandrouka.by)";
const BASE = "https://minsktourism.by";

export async function fetchMinskTourismEvents(): Promise<ServerEvent[]> {
  try {
    const res = await fetch(`${BASE}/en/events/`, {
      headers: { "User-Agent": UA, Accept: "text/html" },
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) return [];
    const html = await res.text();
    return parseMinskTourism(html);
  } catch {
    return [];
  }
}

// Russian version — try as fallback
export async function fetchMinskTourismRu(): Promise<ServerEvent[]> {
  try {
    const res = await fetch(`${BASE}/ru/events/`, {
      headers: { "User-Agent": UA, Accept: "text/html" },
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) return [];
    const html = await res.text();
    return parseMinskTourism(html);
  } catch {
    return [];
  }
}

function parseMinskTourism(html: string): ServerEvent[] {
  const $ = cheerio.load(html);
  const events: ServerEvent[] = [];
  const now = new Date().toISOString();

  // Strategy 1: common event containers
  const selectors = [
    ".events-item",
    ".event-card",
    ".news-list-item",
    ".events-issuance .item",
    "[data-event-id]",
    ".event",
    '.item[data-date]',
    "article",
    ".events-list > div",
    ".events > div",
  ];

  let items = $(selectors.join(","));
  if (items.length === 0) {
    items = $(".sections .events > div, .events-body > div, .event-wrap > div, .list-events > div");
  }
  if (items.length === 0) {
    items = $(".content .item, .main-content .item, #content .item");
  }

  items.each((_idx: number, el: any) => {
    const $el = $(el);
    const title = $el.find(".title, h3, h4, .event-title, .name, a").first().text().trim();
    if (!title || title.length < 3) return;

    // Date parsing
    let date = "";
    const dateText =
      $el.find(".date, .day, time, [data-date]").first().attr("datetime") ||
      $el.find(".date, .day, time, [data-date]").first().text().trim() ||
      $el.attr("data-date") || "";

    if (dateText) {
      const ddMMyyyy = dateText.match(/(\d{2})\.(\d{2})\.(\d{4})/);
      if (ddMMyyyy) {
        date = `${ddMMyyyy[3]}-${ddMMyyyy[2]}-${ddMMyyyy[1]}`;
      } else {
        const isoMatch = dateText.match(/(\d{4}-\d{2}-\d{2})/);
        if (isoMatch) date = isoMatch[1];
      }
    }
    if (!date) return;

    // Filter: only future/current events
    const eventDate = new Date(date);
    if (eventDate < new Date(Date.now() - 86400000)) return;

    const location =
      $el.find(".location, .place, .venue, .address").first().text().trim() || "Minsk";
    const category =
      $el.find(".category, .tag, .type, .genre").first().text().trim() || "Event";
    const priceText = $el.find(".price, .cost").first().text().trim();
    const imageSrc = $el.find("img").first().attr("src");
    const link = $el.find("a").first().attr("href") || "";
    const time = $el.find(".time, .schedule").first().text().trim();
    const description = $el.find(".description, .text, p").first().text().trim().slice(0, 300);

    let fullUrl = BASE + "/en/events/";
    if (link) {
      if (link.startsWith("http")) fullUrl = link;
      else if (link.startsWith("/")) fullUrl = BASE + link;
      else fullUrl = BASE + "/" + link;
    }

    const isFree =
      priceText.toLowerCase().includes("free") ||
      priceText.toLowerCase().includes("бесплатн") ||
      priceText.toLowerCase().includes("без") ||
      priceText.toLowerCase().includes("вход свободный");

    events.push({
      id: `mt-${Buffer.from(title + date).toString("hex").slice(0, 20)}`,
      source: "minsktourism",
      sourceUrl: fullUrl,
      title,
      shortDescription: description || undefined,
      category,
      imageUrl: imageSrc?.startsWith("//") ? `https:${imageSrc}` : imageSrc,
      dateStart: date,
      time: time || undefined,
      locationName: location,
      city: "Minsk",
      price: priceText || undefined,
      isFree,
      externalUrl: fullUrl,
      lastFetchedAt: now,
    });
  });

  return events;
}
