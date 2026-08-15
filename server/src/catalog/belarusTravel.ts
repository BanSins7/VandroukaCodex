import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";

export const BELARUS_TRAVEL_BASE_URL = "https://ru.belarus.travel";
export const BELARUS_TRAVEL_REUSE_NOTICE = "Перепечатка материалов возможна только с использованием активной ссылки на ресурс";

export function getBelarusTravelGeoapifyApiKey(): string {
  const envKey = process.env.GEOAPIFY_API_KEY?.trim();
  if (envKey) return envKey;

  const candidates = [
    path.resolve(process.cwd(), "geoapify.local.key"),
    path.resolve(process.cwd(), ".cache", "belarus-travel-geoapify.key"),
    path.resolve(process.cwd(), "server", "geoapify.local.key"),
    path.resolve(process.cwd(), "server", ".cache", "belarus-travel-geoapify.key"),
  ];
  for (const keyPath of candidates) {
    try {
      const fileKey = fs.readFileSync(keyPath, "utf8").trim();
      if (fileKey) return fileKey;
    } catch {
      // Try the next local one-shot key location.
    }
  }
  return "";
}

export type BelarusTravelCategory = "culture" | "food" | "nature" | "entertainment";
export type BelarusTravelObjectKind = "attraction" | "lodging";

export type BelarusTravelCard = {
  sourceUrl: string;
  slug: string;
  title: string;
  description: string;
  category: BelarusTravelCategory;
  objectKind: BelarusTravelObjectKind;
  sourceCategory: string | null;
  sourceTags: string[];
  address: string | null;
  city: string | null;
  region: string | null;
  latitude: number | null;
  longitude: number | null;
  geocodingSource: "belarus.travel" | "nominatim" | "geoapify" | null;
  entryFee: number | null;
  priceDetails: string | null;
  workingHours: string | null;
  durationMinutes: number | null;
  durationDetails: string | null;
  imageUrl: string | null;
  contactWebsite: string | null;
  contactEmail: string | null;
  contactPhone: string | null;
  fetchedAt: string;
};

type JsonObject = Record<string, unknown>;

export type FetchOptions = {
  userAgent?: string;
  timeoutMs?: number;
  retries?: number;
  minDelayMs?: number;
};

export type RobotsPolicy = {
  allowed: boolean;
  crawlDelayMs: number;
  sitemapUrls: string[];
  robotsUrl: string;
  warning: string | null;
};

const DEFAULT_AGENT = "VandroukaCatalogImporter/1.0 (+https://beltripplanner.com)";
const DEFAULT_TIMEOUT = 20_000;
const DEFAULT_RETRIES = 3;
const DEFAULT_DELAY = 450;
const BELARUS_BOUNDS = { minLat: 51.2, maxLat: 56.2, minLng: 23.1, maxLng: 32.9 };

let lastRequestStartedAt = 0;
let requestGate: Promise<void> = Promise.resolve();
let nominatimLastStartedAt = 0;
let nominatimGate: Promise<void> = Promise.resolve();
let geoapifyLastStartedAt = 0;
let geoapifyGate: Promise<void> = Promise.resolve();

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, Math.max(0, ms)));
}

export function decodeHtmlEntities(input: string): string {
  const named: Record<string, string> = {
    amp: "&", quot: '"', apos: "'", lt: "<", gt: ">", nbsp: " ", laquo: "«", raquo: "»",
    ndash: "–", mdash: "—", hellip: "…", bull: "•", middot: "·", copy: "©", reg: "®",
  };
  return input
    .replace(/&#(\d+);/g, (_, value: string) => String.fromCodePoint(Number(value)))
    .replace(/&#x([0-9a-f]+);/gi, (_, value: string) => String.fromCodePoint(Number.parseInt(value, 16)))
    .replace(/&([a-z]+);/gi, (match, value: string) => named[value.toLowerCase()] ?? match);
}

export function plainText(input: string | null | undefined, max = 5_000): string {
  return decodeHtmlEntities(String(input ?? ""))
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, " ")
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, " ")
    .replace(/<br\s*\/?\s*>/gi, "\n")
    .replace(/<\/(p|li|div|section|h[1-6])\s*>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/[\t\r ]+/g, " ")
    .replace(/\n\s*\n+/g, "\n")
    .trim()
    .slice(0, max);
}

function attrValue(html: string, attr: string, value: string, targetAttr: string): string | null {
  const tags = html.match(/<meta\b[^>]*>/gi) ?? [];
  for (const tag of tags) {
    const a = tag.match(new RegExp(`${attr}\\s*=\\s*["']([^"']+)["']`, "i"))?.[1];
    if (a?.toLowerCase() !== value.toLowerCase()) continue;
    const target = tag.match(new RegExp(`${targetAttr}\\s*=\\s*["']([^"']*)["']`, "i"))?.[1];
    if (target) return decodeHtmlEntities(target).trim();
  }
  return null;
}

function metaContent(html: string, key: string): string | null {
  return attrValue(html, "property", key, "content") ?? attrValue(html, "name", key, "content");
}

function h1Text(html: string): string | null {
  const match = html.match(/<h1\b[^>]*>([\s\S]*?)<\/h1>/i);
  return match ? plainText(match[1], 300) : null;
}

function absolutize(raw: string | null | undefined, baseUrl: string): string | null {
  if (!raw?.trim()) return null;
  try {
    const url = new URL(decodeHtmlEntities(raw.trim()), baseUrl);
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    return url.toString();
  } catch {
    return null;
  }
}

function usableBelarusTravelImageUrl(raw: string | null | undefined, pageUrl: string): string | null {
  const absolute = absolutize(raw, pageUrl);
  if (!absolute) return null;
  try {
    const url = new URL(absolute);
    // Some Belarus.travel pages expose a CDN directory placeholder ("/Files/") as og:image.
    // It is not an image and returns HTTP 403, so do not send it into the photo pipeline.
    if (/\/Files\/?$/i.test(url.pathname)) return null;
    return url.toString();
  } catch {
    return null;
  }
}

function jsonLdBlocks(html: string): unknown[] {
  const results: unknown[] = [];
  const regex = /<script\b[^>]*type\s*=\s*["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  for (const match of html.matchAll(regex)) {
    const raw = decodeHtmlEntities(match[1] ?? "").trim();
    if (!raw) continue;
    try { results.push(JSON.parse(raw)); } catch { /* malformed third-party JSON-LD */ }
  }
  return results;
}

function walkObjects(value: unknown, out: JsonObject[] = []): JsonObject[] {
  if (Array.isArray(value)) {
    for (const item of value) walkObjects(item, out);
    return out;
  }
  if (value && typeof value === "object") {
    const object = value as JsonObject;
    out.push(object);
    for (const child of Object.values(object)) walkObjects(child, out);
  }
  return out;
}

function stringValue(value: unknown): string | null {
  if (typeof value === "string" && value.trim()) return value.trim();
  return null;
}

function numberValue(value: unknown): number | null {
  const parsed = Number(typeof value === "string" ? value.replace(",", ".") : value);
  return Number.isFinite(parsed) ? parsed : null;
}

function insideBelarus(lat: number, lng: number): boolean {
  return lat >= BELARUS_BOUNDS.minLat && lat <= BELARUS_BOUNDS.maxLat && lng >= BELARUS_BOUNDS.minLng && lng <= BELARUS_BOUNDS.maxLng;
}

function coordinatesFromJsonLd(html: string): { lat: number; lng: number } | null {
  for (const root of jsonLdBlocks(html)) {
    for (const object of walkObjects(root)) {
      const latitude = numberValue(object.latitude ?? (object.geo as JsonObject | undefined)?.latitude);
      const longitude = numberValue(object.longitude ?? (object.geo as JsonObject | undefined)?.longitude);
      if (latitude != null && longitude != null && insideBelarus(latitude, longitude)) return { lat: latitude, lng: longitude };
    }
  }
  return null;
}

function coordinatesFromHtml(html: string): { lat: number; lng: number } | null {
  const decoded = decodeHtmlEntities(html).replace(/%2C/gi, ",").replace(/%3A/gi, ":");
  const latLngPatterns: RegExp[] = [
    /["']?(?:lat|latitude)["']?\s*[:=]\s*["']?([5][1-6](?:\.\d+)?)["']?[\s\S]{0,160}?["']?(?:lng|lon|longitude)["']?\s*[:=]\s*["']?((?:2[3-9]|3[0-2])(?:\.\d+)?)/i,
    /(?:data-lat(?:itude)?)["']?\s*=\s*["']([5][1-6](?:\.\d+)?)["'][\s\S]{0,260}?(?:data-(?:lng|lon|longitude))["']?\s*=\s*["']((?:2[3-9]|3[0-2])(?:\.\d+)?)["']/i,
    /(?:L\.marker|marker)\s*\(\s*\[\s*([5][1-6](?:\.\d+)?)\s*,\s*((?:2[3-9]|3[0-2])(?:\.\d+)?)\s*\]/i,
    /(?:mlat|latitude)=([5][1-6](?:\.\d+)?)[^"'\s&]{0,80}&(?:amp;)?(?:mlon|longitude)=((?:2[3-9]|3[0-2])(?:\.\d+)?)/i,
    /(?:@|(?:q|query|center)=)([5][1-6](?:\.\d+)?)\s*,\s*((?:2[3-9]|3[0-2])(?:\.\d+)?)/i,
    /(?:center|coordinates?)\s*[:=]\s*\[\s*([5][1-6](?:\.\d+)?)\s*,\s*((?:2[3-9]|3[0-2])(?:\.\d+)?)\s*\]/i,
  ];
  for (const pattern of latLngPatterns) {
    const match = decoded.match(pattern);
    if (!match) continue;
    const lat = Number(match[1]);
    const lng = Number(match[2]);
    if (Number.isFinite(lat) && Number.isFinite(lng) && insideBelarus(lat, lng)) return { lat, lng };
  }

  const lngLatPatterns: RegExp[] = [
    /["']?(?:lng|lon|longitude)["']?\s*[:=]\s*["']?((?:2[3-9]|3[0-2])(?:\.\d+)?)["']?[\s\S]{0,160}?["']?(?:lat|latitude)["']?\s*[:=]\s*["']?([5][1-6](?:\.\d+)?)/i,
    /(?:ll|pt)=((?:2[3-9]|3[0-2])(?:\.\d+)?)\s*,\s*([5][1-6](?:\.\d+)?)/i,
  ];
  for (const pattern of lngLatPatterns) {
    const match = decoded.match(pattern);
    if (!match) continue;
    const lng = Number(match[1]);
    const lat = Number(match[2]);
    if (Number.isFinite(lat) && Number.isFinite(lng) && insideBelarus(lat, lng)) return { lat, lng };
  }
  return null;
}

function sectionAfterHeading(html: string, heading: RegExp, max = 4_000): string | null {
  const headingRegex = /<h([1-6])\b[^>]*>([\s\S]*?)<\/h\1>/gi;
  const headings = [...html.matchAll(headingRegex)];
  for (let i = 0; i < headings.length; i += 1) {
    const label = plainText(headings[i]![2], 200);
    if (!heading.test(label)) continue;
    const start = (headings[i]!.index ?? 0) + headings[i]![0].length;
    const nextHeading = headings[i + 1]?.index ?? html.length;
    const mainClose = html.indexOf("</main>", start);
    const next = mainClose >= 0 ? Math.min(nextHeading, mainClose) : nextHeading;
    return plainText(html.slice(start, next), max) || null;
  }
  return null;
}

function normalizeComparableText(value: string): string {
  return plainText(value, 3_000)
    .toLowerCase()
    .replace(/[«»„“”"'’`]/g, "")
    .replace(/ё/g, "е")
    .replace(/[^a-zа-я0-9]+/gi, " ")
    .trim();
}

function stripSourceBoilerplate(value: string): string {
  return value
    .replace(/©\s*20\d{2}\s*[-–—]\s*20\d{2}\s+Национальное агентство по туризму[\s\S]*$/i, "")
    .replace(/Перепечатка материалов возможна только с использованием активной ссылки на ресурс\.?/gi, "")
    .replace(/официальный туристический портал Беларуси/gi, "")
    .replace(/Адрес для обратной связи\s*:\s*info@belarustourism\.by/gi, "")
    .replace(/\binfo@belarustourism\.by\b/gi, "")
    .trim();
}

function extractDescription(html: string, title = ""): string {
  const normalizedTitle = normalizeComparableText(title);
  const content = html.match(/<main\b[^>]*>([\s\S]*?)<\/main>/i)?.[1] ?? html;
  const paragraphs = [...content.matchAll(/<p\b[^>]*>([\s\S]*?)<\/p>/gi)]
    .map((match) => stripSourceBoilerplate(plainText(match[1], 1_600)))
    .filter((text) => text.length >= 45)
    .filter((text) => !/^(адрес|контакты|стоимость|цена|вход|продолжительность|режим работы|время работы|телефон|e-?mail|сайт)\b/i.test(text))
    .filter((text) => !/belarus\.travel|официальный туристический портал/i.test(text))
    .filter((text) => {
      const compact = text.replace(/\s+/g, " ").trim();
      const hasSchedule = /(?:\b(?:пн|вт|ср|чт|пт|сб|вс)\b|понедельник|вторник|среда|четверг|пятница|суббота|воскресенье|ежедневно|круглосуточно|\b\d{1,2}[:.]\d{2}\s*[-–—]\s*\d{1,2}[:.]\d{2}\b)/i.test(compact);
      const hasPrice = /(?:\b(?:BYN|бел\.?\s*руб|руб(?:лей|ля|\.)?|р\.|коп\.)\b|\b\d+[,.]?\d*\s*(?:BYN|руб|р\.|коп\.))/i.test(compact);
      return !(hasSchedule || hasPrice);
    });

  const paragraphDescription = stripSourceBoilerplate(paragraphs.slice(0, 5).join("\n\n").slice(0, 3_500));
  if (paragraphDescription.length >= 100) return paragraphDescription;

  const ld = jsonLdBlocks(html).flatMap((root) => walkObjects(root));
  const ldDescription = ld.map((object) => stringValue(object.description)).find((value) => value && plainText(value).length >= 60);
  const meta = metaContent(html, "og:description") ?? metaContent(html, "description");
  for (const candidate of [ldDescription, meta]) {
    const text = stripSourceBoilerplate(plainText(candidate, 2_400));
    const normalized = normalizeComparableText(text);
    const isJustTitle = Boolean(normalizedTitle)
      && (normalized === normalizedTitle || (normalized.startsWith(normalizedTitle) && normalized.length <= normalizedTitle.length + 20));
    if (text.length >= 60 && !isJustTitle && !/официальный туристический портал/i.test(text)) return text;
  }

  return paragraphDescription;
}

function dedupeAddressSegments(value: string): string {
  const seen = new Set<string>();
  const parts: string[] = [];
  for (const raw of value.split(",")) {
    const part = raw.replace(/\s+/g, " ").trim();
    if (!part) continue;
    // Treat "г. Гомель" and "Гомель" as the same locality segment.
    // Belarus.travel occasionally repeats a city with and without the settlement prefix.
    const key = normalizeComparableText(
      part
        .replace(/^(?:г\.?|город|д\.?|деревня|аг\.?|агрогородок|п\.?|пос\.?|пос[её]лок)\s+/i, "")
        .replace(/\.$/, ""),
    );
    if (seen.has(key)) continue;
    seen.add(key);
    parts.push(part);
  }
  return parts.join(", ");
}

function extractAddress(html: string): string | null {
  const plain = plainText(html, 30_000);
  const lineMatch = plain.match(/(?:^|\n)\s*Адрес\s*:?\s*\n?([^\n]{5,350})/i);
  if (lineMatch?.[1]) return dedupeAddressSegments(lineMatch[1].replace(/^[-•*]\s*/, "").trim());

  const htmlMatch = html.match(/Адрес\s*:?\s*<\/[^>]+>\s*(?:<[^>]+>\s*){0,4}([^<]{5,350})/i);
  return htmlMatch?.[1] ? dedupeAddressSegments(plainText(htmlMatch[1], 350)) : null;
}

const REGION_MAP: Array<[RegExp, string]> = [
  [/брестск(?:ая|ой)\s+област/i, "Брестская область"],
  [/витебск(?:ая|ой)\s+област/i, "Витебская область"],
  [/гомельск(?:ая|ой)\s+област/i, "Гомельская область"],
  [/гродненск(?:ая|ой)\s+област/i, "Гродненская область"],
  [/минск(?:ая|ой)\s+област/i, "Минская область"],
  [/могил[её]вск(?:ая|ой)\s+област/i, "Могилевская область"],
];

export function regionFromAddress(address: string | null): string | null {
  if (!address) return null;
  for (const [pattern, region] of REGION_MAP) if (pattern.test(address)) return region;
  if (/(?:^|[,\s])(?:г\.?\s*)?минск(?:[,\s]|$)/i.test(address)) return "Минск";
  return null;
}

function cleanSettlement(value: string): string {
  return value.replace(/[.;].*$/, "").replace(/\s{2,}/g, " ").trim();
}

export function cityFromAddress(address: string | null): string | null {
  if (!address) return null;
  if (/(?:^|,)\s*(?:г\.?\s*)?минск(?:\s*,|$)/i.test(address)) return "Минск";
  const patterns = [
    /(?:^|,)\s*(?:г\.\s*|город\s+)([А-ЯЁІЎ][А-Яа-яЁёІіЎў'’\- ]{1,70}?)(?=\s*[,.;]|$)/i,
    /(?:^|,)\s*(?:аг\.\s*|агрогородок\s+)([А-ЯЁІЎ][А-Яа-яЁёІіЎў'’\- ]{1,70}?)(?=\s*[,.;]|$)/i,
    /(?:^|,)\s*(?:д\.\s*|деревня\s+)([А-ЯЁІЎ][А-Яа-яЁёІіЎў'’\- ]{1,70}?)(?=\s*[,.;]|$)/i,
    /(?:^|,)\s*(?:п\.\s*|пос\.\s*|поселок\s+|посёлок\s+|г\.\s*п\.\s*|городской поселок\s+|городской посёлок\s+)([А-ЯЁІЎ][А-Яа-яЁёІіЎў'’\- ]{1,70}?)(?=\s*[,.;]|$)/i,
  ];
  for (const pattern of patterns) {
    const match = address.match(pattern);
    if (match?.[1]) return cleanSettlement(match[1]);
  }

  const parts = address.split(",").map((part) => part.trim()).filter(Boolean);
  const locality = parts.find((part) => !/(област|район|сельсовет|ул\.|улиц|просп|д\.|дом\s*\d|корп|строен)/i.test(part) && /^[А-ЯЁІЎ][А-Яа-яЁёІіЎў'’\- ]{2,50}$/.test(part));
  return locality ? cleanSettlement(locality) : null;
}

function localityFromNarrative(description: string): string | null {
  const patterns = [
    /(?:возле|около|вблизи|рядом\s+с)\s+(?:деревни|деревней|агрогородка|пос[её]лка)\s+([А-ЯЁІЎ][А-Яа-яЁёІіЎў'’\-]{2,60})/u,
    /(?:в|на\s+территории)\s+(?:деревне|агрогородке|пос[её]лке)\s+([А-ЯЁІЎ][А-Яа-яЁёІіЎў'’\-]{2,60})/u,
  ];
  for (const pattern of patterns) {
    const match = description.match(pattern);
    if (match?.[1]) return cleanSettlement(match[1]);
  }
  return null;
}

function titleLocalityHint(title: string): string | null {
  const match = title.match(/(?:^|\s)в\s+(?:(?:деревне|агрогородке|пос[её]лке|городе)\s+)?([А-ЯЁІЎ][А-Яа-яЁёІіЎў'’\-]{3,60})\s*$/u);
  return match?.[1] ? cleanSettlement(match[1]) : null;
}

function localityHintMatches(hint: string, haystack: string): boolean {
  const normalizedHint = normalizeComparableText(hint);
  const normalizedHaystack = normalizeComparableText(haystack);
  if (!normalizedHint || !normalizedHaystack) return false;
  if (normalizedHaystack.includes(normalizedHint)) return true;
  // Russian/Belarusian place names in titles are often inflected: Минске -> Минск,
  // Бобруйске -> Бобруйск, Староельне -> Староельня. Compare a stable stem.
  for (let trim = 1; trim <= 2; trim += 1) {
    const stem = normalizedHint.slice(0, Math.max(0, normalizedHint.length - trim));
    if (stem.length >= 4 && normalizedHaystack.includes(stem)) return true;
  }
  return false;
}

function rubricSlugs(html: string, pageUrl: string): string[] {
  const result = new Set<string>();
  const content = html.match(/<main\b[^>]*>([\s\S]*?)<\/main>/i)?.[1] ?? html;
  const linkRegex = /<a\b[^>]*href\s*=\s*["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi;
  for (const match of content.matchAll(linkRegex)) {
    const absolute = absolutize(match[1], pageUrl);
    if (!absolute) continue;
    const url = new URL(absolute);
    const rubric = url.pathname.match(/^\/rubrics\/([^/?#]+)/i)?.[1];
    if (rubric) result.add(decodeURIComponent(rubric).toLowerCase());
  }
  return [...result];
}

function categorize(title: string, tags: string[], description: string): { category: BelarusTravelCategory; sourceCategory: string | null } {
  const tagText = tags.join(" ").toLowerCase();
  const sourceCategory = tags[0] ?? null;
  if (/(?:^|[-_])(gastronomic|food|cuisine)(?:$|[-_])|^gastronomic$/i.test(tagText)) return { category: "food", sourceCategory };
  if (/(?:eco|nature|hunt|rural|green)-?tourism|^nature$/i.test(tagText)) return { category: "nature", sourceCategory };
  if (/(?:sport|active|entertainment|adventure)/i.test(tagText)) return { category: "entertainment", sourceCategory };

  const text = `${title} ${description.slice(0, 700)}`.toLowerCase();
  const food = /(ресторан|кафе|бар\b|харчевн|закусочн|кофейн|пиццер|гастроном|кухн|фермер|дегустац|винодель|пивовар|food|restaurant|cafe)/i;
  const nature = /(заказник|заповедник|национальн(?:ый|ого)\s+парк|озер|водопад|лес\b|болот|экотроп|природ|карьер|родник|питомник|nature|reserve|lake|forest|trail)/i;
  const entertainment = /(зоопарк|аквапарк|бассейн|физкультур|спорт|фок\b|сдюшор|театр|цирк|кино|картинг|развлеч|активн(?:ый|ого)\s+отдых|сплав|горнолыж|entertainment|active)/i;
  const category: BelarusTravelCategory = food.test(text) ? "food" : nature.test(text) ? "nature" : entertainment.test(text) ? "entertainment" : "culture";
  return { category, sourceCategory };
}

function objectKind(title: string, tags: string[], description: string): BelarusTravelObjectKind {
  const text = `${title} ${tags.join(" ")} ${description.slice(0, 500)}`.toLowerCase();
  return /(?:гостинич|гостиниц|отел(?:ь|я|и|ей)|мотел|hostel|хостел|санатор|пансионат|дом\s+отдыха|база\s+отдыха|агроусад|апарт[- ]?отел)/i.test(text)
    ? "lodging"
    : "attraction";
}

function extractDuration(html: string): { minutes: number | null; details: string | null } {
  const plain = plainText(html, 30_000);
  const match = plain.match(/(?:продолжительность|длительность)(?:\s+(?:тура|экскурсии|посещения|маршрута))?\s*:?\s*([^\n]{1,180})/i);
  const details = match?.[1]?.trim() ?? null;
  if (!details) return { minutes: null, details: null };
  const hourMatch = details.match(/(\d{1,2}(?:[.,]\d{1,2})?)(?:\s*\/\s*\d{1,2}(?:[.,]\d{1,2})?)?\s*(?:ч(?:ас(?:а|ов)?)?\.?|hours?)/i);
  if (hourMatch?.[1]) {
    const hours = Number(hourMatch[1].replace(",", "."));
    if (Number.isFinite(hours) && hours > 0 && hours <= 168) return { minutes: Math.round(hours * 60), details };
  }
  const minuteMatch = details.match(/(\d{1,4})\s*(?:мин(?:ут(?:а|ы)?)?\.?|minutes?)/i);
  if (minuteMatch?.[1]) {
    const minutes = Number(minuteMatch[1]);
    if (Number.isFinite(minutes) && minutes > 0 && minutes <= 10_080) return { minutes, details };
  }
  return { minutes: null, details };
}

function parsePriceNumbers(text: string): number[] {
  const normalized = text.replace(/\u00a0/g, " ");
  const numbers: number[] = [];
  for (const range of normalized.matchAll(/от\s+(\d{1,6}(?:[.,]\d{1,2})?)\s+до\s+(\d{1,6}(?:[.,]\d{1,2})?)\s*(?:бел(?:орусск(?:их|ого|ий|ие))?\.?\s*)?(?:руб(?:л(?:ей|я|ь))?\.?|р\.|BYN)/gi)) {
    const value = Number(range[1]!.replace(",", "."));
    if (Number.isFinite(value) && value >= 0 && value <= 1_000_000) numbers.push(value);
  }
  for (const match of normalized.matchAll(/(\d{1,6})(?:[.,](\d{1,2}))?\s*(?:бел(?:орусск(?:их|ого|ий|ие))?\.?\s*)?(?:руб(?:л(?:ей|я|ь))?\.?|р\.|BYN)\s*(?:(\d{1,2})\s*коп(?:еек|ейки|\.)?)?/gi)) {
    const rubles = Number(match[1]);
    const decimal = match[2] ? Number(`0.${match[2].padEnd(2, "0")}`) : 0;
    const kopeks = match[3] ? Number(match[3]) / 100 : 0;
    const value = Math.round((rubles + decimal + kopeks) * 100) / 100;
    if (Number.isFinite(value) && value >= 0 && value <= 1_000_000) numbers.push(value);
  }
  return numbers;
}

export function extractPrice(html: string): { entryFee: number | null; priceDetails: string | null } {
  const explicit = sectionAfterHeading(html, /^(?:стоимость(?:\s+(?:посещения|билетов?|услуг))?|цена|цены|тариф|тарифы)\s*:?\s*$/i, 2_500);
  const plain = plainText(html, 30_000);
  let details = explicit;
  if (!details) {
    const currentPrice = plain.match(/(?:ориентировочная\s+стоимость|стоимость\s+(?:посещения|услуг[аи]?|билета|входа|экскурсии|маршрута|сплава|проката|программы|сеанса|занятия|номера)|цена\s+(?:разового\s+)?посещения|входн(?:ой|ого)\s+билет)[^\n]{0,700}/i)?.[0] ?? null;
    details = currentPrice ? currentPrice.slice(0, 1_500) : null;
  }
  if (!details) return { entryFee: null, priceDetails: null };
  if (/(?:вход\s+свободн|бесплатн(?:о|ый|ое|ая)\s*(?:посещение|вход)?)/i.test(details)) {
    return { entryFee: 0, priceDetails: details };
  }
  const numbers = parsePriceNumbers(details).filter((value) => value >= 0);
  const groupOnly = /(?:на|за)\s+групп(?:у|ы)|групп(?:а|е)\s+до\s+\d+/i.test(details)
    && !/(?:индивидуальн|разового\s+посещения|входн(?:ой|ого)\s+билет|для\s+(?:детей|взрослых|посетител|остальных))/i.test(details);
  return { entryFee: groupOnly ? null : (numbers.length ? Math.min(...numbers) : null), priceDetails: details };
}

function looksLikeOpeningHours(value: string | null | undefined): boolean {
  if (!value) return false;
  return /(?:\b(?:[01]?\d|2[0-3])[:.]\d{2}\b|ежедневн|круглосуточ|выходн|понедель|вторник|сред[аы]|четверг|пятниц|суббот|воскресен|пн\b|вт\b|ср\b|чт\b|пт\b|сб\b|вс\b)/i.test(value);
}

function extractWorkingHours(html: string): string | null {
  const section = sectionAfterHeading(html, /^(режим|время|часы)\s+работы(?:\s|:|$)/i, 1_500);
  if (section && looksLikeOpeningHours(section)) return section;
  const plain = plainText(html, 30_000);
  const inline = plain.match(/(?:режим|время|часы)\s+работы\s*:?\s*([^\n]{5,900})/i)?.[1]?.trim() ?? null;
  if (looksLikeOpeningHours(inline)) return inline;
  const works = plain.match(/(?:музей|объект|центр|комплекс|заведение|усадьба|парк)\s+работает\s*:?\s*([^\n]{4,600}(?:\n[•*–—-]?\s*[^\n]{4,220}){0,4})/i)?.[1]?.trim() ?? null;
  return looksLikeOpeningHours(works) ? works : null;
}

function extractContacts(html: string, pageUrl: string): { website: string | null; email: string | null; phone: string | null } {
  const contactIndex = html.search(/контакты\s*:?/i);
  if (contactIndex < 0) return { website: null, email: null, phone: null };
  const after = html.slice(contactIndex + 1);
  const addressIndex = after.search(/Адрес\s*:?/i);
  const nextHeadingIndex = after.search(/<h[1-6]\b/i);
  const boundaries = [addressIndex, nextHeadingIndex].filter((value) => value >= 0);
  const endOffset = boundaries.length ? Math.min(...boundaries) : 4_000;
  const fragment = html.slice(contactIndex, Math.min(html.length, contactIndex + 1 + Math.max(600, endOffset)));
  const fragmentText = plainText(fragment, 6_000);
  const rawEmail = fragment.match(/href\s*=\s*["']mailto:([^"'?]+)[^"']*["']/i)?.[1]
    ?? fragmentText.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i)?.[0]
    ?? null;
  const email = rawEmail && !/@belarustourism\.by$/i.test(rawEmail.trim()) ? rawEmail.trim() : null;
  const telRaw = fragment.match(/href\s*=\s*["']tel:([^"']+)["']/i)?.[1] ?? null;
  const phone = telRaw
    ? decodeURIComponent(telRaw).replace(/\s+/g, " ").trim()
    : fragmentText.match(/(?:\+375|8\s*0)[\s()\-\d]{7,20}/)?.[0]?.trim() ?? null;

  let website: string | null = null;
  const linkRegex = /<a\b[^>]*href\s*=\s*["']([^"']+)["'][^>]*>/gi;
  for (const match of fragment.matchAll(linkRegex)) {
    const absolute = absolutize(match[1], pageUrl);
    if (!absolute) continue;
    const url = new URL(absolute);
    if (url.hostname.endsWith("belarus.travel") || url.hostname.endsWith("belarustourism.by")) continue;
    if (url.protocol === "http:" || url.protocol === "https:") { website = absolute; break; }
  }
  return { website, email, phone };
}

function imageFromJsonLd(html: string, pageUrl: string): string | null {
  for (const root of jsonLdBlocks(html)) {
    for (const object of walkObjects(root)) {
      const image = object.image;
      if (typeof image === "string") return absolutize(image, pageUrl);
      if (Array.isArray(image)) {
        const hit = image.find((value) => typeof value === "string");
        if (typeof hit === "string") return absolutize(hit, pageUrl);
      }
      if (image && typeof image === "object") {
        const url = stringValue((image as JsonObject).url ?? (image as JsonObject).contentUrl);
        if (url) return absolutize(url, pageUrl);
      }
    }
  }
  return null;
}

function sourceSlug(url: string): string {
  const slug = new URL(url).pathname.match(/^\/landmarks\/([^/?#]+)/i)?.[1] ?? "place";
  return decodeURIComponent(slug).replace(/[^a-z0-9_-]+/gi, "-").replace(/^-+|-+$/g, "").toLowerCase() || "place";
}

export function stableBelarusTravelId(url: string): string {
  const slug = sourceSlug(url).slice(0, 110);
  const hash = createHash("sha256").update(url).digest("hex").slice(0, 10);
  return `belarus-travel-${slug}-${hash}`;
}

export function hasBelarusTravelReuseNotice(html: string): boolean {
  return plainText(html, 60_000).toLowerCase().includes(BELARUS_TRAVEL_REUSE_NOTICE.toLowerCase());
}

export function parseBelarusTravelLandmark(html: string, pageUrl: string, fetchedAt = new Date().toISOString()): BelarusTravelCard {
  const title = plainText(h1Text(html) ?? metaContent(html, "og:title") ?? "", 300)
    .replace(/\s*[-–—]\s*Belarus\.travel\s*$/i, "")
    .trim();
  if (!title) throw new Error("Landmark page has no title");
  const description = extractDescription(html, title);
  if (!description) throw new Error("Landmark page has no usable description");

  const address = extractAddress(html);
  const tags = rubricSlugs(html, pageUrl);
  const category = categorize(title, tags, description);
  const kind = objectKind(title, tags, description);
  const price = extractPrice(html);
  const duration = extractDuration(html);
  const embeddedCoords = coordinatesFromJsonLd(html) ?? coordinatesFromHtml(html);
  const contacts = extractContacts(html, pageUrl);

  return {
    sourceUrl: new URL(pageUrl).toString(),
    slug: sourceSlug(pageUrl),
    title,
    description,
    category: category.category,
    objectKind: kind,
    sourceCategory: category.sourceCategory,
    sourceTags: tags,
    address,
    city: cityFromAddress(address) ?? localityFromNarrative(description),
    region: regionFromAddress(address),
    latitude: embeddedCoords?.lat ?? null,
    longitude: embeddedCoords?.lng ?? null,
    geocodingSource: embeddedCoords ? "belarus.travel" : null,
    entryFee: price.entryFee,
    priceDetails: price.priceDetails,
    workingHours: extractWorkingHours(html),
    durationMinutes: duration.minutes,
    durationDetails: duration.details,
    imageUrl: usableBelarusTravelImageUrl(metaContent(html, "og:image"), pageUrl)
      ?? usableBelarusTravelImageUrl(imageFromJsonLd(html, pageUrl), pageUrl),
    contactWebsite: contacts.website,
    contactEmail: contacts.email,
    contactPhone: contacts.phone,
    fetchedAt,
  };
}

async function throttle(minDelayMs: number) {
  const turn = requestGate.then(async () => {
    const wait = lastRequestStartedAt + minDelayMs - Date.now();
    if (wait > 0) await sleep(wait);
    lastRequestStartedAt = Date.now();
  });
  requestGate = turn.catch(() => undefined);
  await turn;
}

export async function fetchBelarusTravelText(url: string, options: FetchOptions = {}): Promise<string> {
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT;
  const retries = options.retries ?? DEFAULT_RETRIES;
  const minDelayMs = options.minDelayMs ?? DEFAULT_DELAY;
  let lastError: Error | null = null;
  for (let attempt = 0; attempt <= retries; attempt += 1) {
    await throttle(minDelayMs);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const response = await fetch(url, {
        redirect: "follow",
        headers: {
          "User-Agent": options.userAgent ?? DEFAULT_AGENT,
          Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.5",
          "Accept-Language": "ru-RU,ru;q=0.9",
        },
        signal: controller.signal,
      });
      if (response.status === 429 || response.status >= 500) {
        throw new Error(`HTTP ${response.status}`);
      }
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      return await response.text();
    } catch (error) {
      lastError = error instanceof Error ? error : new Error(String(error));
      if (attempt >= retries) break;
      await sleep(700 * (attempt + 1));
    } finally {
      clearTimeout(timer);
    }
  }
  throw new Error(`Failed to fetch ${url}: ${lastError?.message ?? "unknown error"}`);
}

function robotsGroups(text: string): Array<{ agents: string[]; disallow: string[]; crawlDelay: number | null }> {
  const groups: Array<{ agents: string[]; disallow: string[]; crawlDelay: number | null }> = [];
  let current: { agents: string[]; disallow: string[]; crawlDelay: number | null } | null = null;
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.replace(/\s+#.*$/, "").trim();
    if (!line) continue;
    const index = line.indexOf(":");
    if (index < 0) continue;
    const key = line.slice(0, index).trim().toLowerCase();
    const value = line.slice(index + 1).trim();
    if (key === "user-agent") {
      if (!current || current.disallow.length || current.crawlDelay != null) {
        current = { agents: [], disallow: [], crawlDelay: null };
        groups.push(current);
      }
      current.agents.push(value.toLowerCase());
    } else if (current && key === "disallow" && value) current.disallow.push(value);
    else if (current && key === "crawl-delay") {
      const seconds = Number(value);
      if (Number.isFinite(seconds) && seconds >= 0) current.crawlDelay = seconds;
    }
  }
  return groups;
}

export async function loadRobotsPolicy(baseUrl = BELARUS_TRAVEL_BASE_URL): Promise<RobotsPolicy> {
  const robotsUrl = new URL("/robots.txt", baseUrl).toString();
  try {
    const text = await fetchBelarusTravelText(robotsUrl, { retries: 1, minDelayMs: 0 });
    const groups = robotsGroups(text);
    const relevant = groups.filter((group) => group.agents.some((agent) => agent === "*" || DEFAULT_AGENT.toLowerCase().includes(agent)));
    const disallowed = relevant.flatMap((group) => group.disallow);
    const allowed = !disallowed.some((path) => path === "/" || "/landmarks/example".startsWith(path));
    const crawlDelaySeconds = relevant.map((group) => group.crawlDelay).filter((value): value is number => value != null).reduce((max, value) => Math.max(max, value), 0);
    const sitemapUrls = [...text.matchAll(/^\s*Sitemap\s*:\s*(\S+)/gim)].map((match) => match[1]!).filter(Boolean);
    return { allowed, crawlDelayMs: Math.max(DEFAULT_DELAY, Math.ceil(crawlDelaySeconds * 1000)), sitemapUrls, robotsUrl, warning: allowed ? null : "robots.txt blocks /landmarks" };
  } catch (error) {
    return { allowed: true, crawlDelayMs: DEFAULT_DELAY, sitemapUrls: [], robotsUrl, warning: `robots.txt unavailable: ${error instanceof Error ? error.message : String(error)}` };
  }
}

function xmlLocs(xml: string): string[] {
  return [...xml.matchAll(/<loc\b[^>]*>([\s\S]*?)<\/loc>/gi)].map((match) => decodeHtmlEntities(match[1] ?? "").trim()).filter(Boolean);
}

function landmarkLinksFromHtml(html: string, pageUrl: string, host: string): string[] {
  const result = new Set<string>();
  for (const match of html.matchAll(/href\s*=\s*["']([^"']+)["']/gi)) {
    const absolute = absolutize(match[1], pageUrl);
    if (!absolute) continue;
    const url = new URL(absolute);
    if (url.hostname !== host) continue;
    if (/^\/landmarks\/[^/?#]+\/?$/i.test(url.pathname)) {
      url.hash = "";
      url.search = "";
      result.add(url.toString().replace(/\/$/, ""));
    }
  }
  return [...result];
}

function crawlLinksFromHtml(html: string, pageUrl: string, host: string): string[] {
  const result = new Set<string>();
  for (const match of html.matchAll(/href\s*=\s*["']([^"']+)["']/gi)) {
    const absolute = absolutize(match[1], pageUrl);
    if (!absolute) continue;
    const url = new URL(absolute);
    if (url.hostname !== host) continue;
    if (/^\/(?:landmarks|rubrics)(?:\/|$)/i.test(url.pathname) || /^\/?(?:\?|$)/.test(url.pathname)) {
      url.hash = "";
      result.add(url.toString());
    }
  }
  return [...result];
}

export async function discoverBelarusTravelLandmarks(options: {
  baseUrl?: string;
  limit?: number;
  crawlDelayMs?: number;
  onProgress?: (message: string) => void;
} = {}): Promise<{ urls: string[]; robots: RobotsPolicy; discovery: "sitemap" | "crawl" | "mixed" }> {
  const baseUrl = options.baseUrl ?? BELARUS_TRAVEL_BASE_URL;
  const host = new URL(baseUrl).hostname;
  const robots = await loadRobotsPolicy(baseUrl);
  if (!robots.allowed) throw new Error(`Import aborted: ${robots.warning}`);
  const delay = Math.max(options.crawlDelayMs ?? 0, robots.crawlDelayMs);
  const limit = options.limit && options.limit > 0 ? options.limit : Number.POSITIVE_INFINITY;
  const landmarks = new Set<string>();
  const sitemaps = new Set<string>([
    ...robots.sitemapUrls,
    new URL("/sitemap.xml", baseUrl).toString(),
    new URL("/sitemap_index.xml", baseUrl).toString(),
  ]);
  const visitedSitemaps = new Set<string>();

  const queue = [...sitemaps];
  while (queue.length && landmarks.size < limit && visitedSitemaps.size < 40) {
    const sitemapUrl = queue.shift()!;
    if (visitedSitemaps.has(sitemapUrl)) continue;
    visitedSitemaps.add(sitemapUrl);
    try {
      const xml = await fetchBelarusTravelText(sitemapUrl, { minDelayMs: delay, retries: 1 });
      for (const raw of xmlLocs(xml)) {
        const absolute = absolutize(raw, baseUrl);
        if (!absolute) continue;
        const url = new URL(absolute);
        if (url.hostname !== host) continue;
        if (/^\/landmarks\/[^/?#]+\/?$/i.test(url.pathname)) {
          url.search = ""; url.hash = "";
          landmarks.add(url.toString().replace(/\/$/, ""));
          if (landmarks.size >= limit) break;
        } else if (/sitemap/i.test(url.pathname) && !visitedSitemaps.has(url.toString())) queue.push(url.toString());
      }
    } catch { /* fallback crawl below */ }
  }
  const sitemapCount = landmarks.size;
  options.onProgress?.(`Sitemap discovery: ${sitemapCount} landmark URLs`);

  if (landmarks.size < limit) {
    const crawlQueue = [new URL("/", baseUrl).toString(), new URL("/landmarks", baseUrl).toString()];
    const visited = new Set<string>();
    while (crawlQueue.length && landmarks.size < limit && visited.size < 1_500) {
      const pageUrl = crawlQueue.shift()!;
      if (visited.has(pageUrl)) continue;
      visited.add(pageUrl);
      let html: string;
      try { html = await fetchBelarusTravelText(pageUrl, { minDelayMs: delay, retries: 1 }); }
      catch { continue; }
      for (const landmark of landmarkLinksFromHtml(html, pageUrl, host)) {
        landmarks.add(landmark);
        if (landmarks.size >= limit) break;
      }
      for (const next of crawlLinksFromHtml(html, pageUrl, host)) {
        if (!visited.has(next) && crawlQueue.length < 2_000) crawlQueue.push(next);
      }
      if (visited.size % 25 === 0) options.onProgress?.(`Fallback crawl: ${visited.size} pages, ${landmarks.size} landmarks`);
    }
  }

  const sortedUrls = [...landmarks].sort();
  const urls = Number.isFinite(limit) ? sortedUrls.slice(0, limit) : sortedUrls;
  return { urls, robots, discovery: sitemapCount > 0 ? (urls.length > sitemapCount ? "mixed" : "sitemap") : "crawl" };
}

function normalizeAddressForQuery(value: string): string {
  return value
    .replace(/\bг\.\s*/gi, "")
    .replace(/\bул\.\s*/gi, "улица ")
    .replace(/\bпр-т\.?\s*/gi, "проспект ")
    .replace(/\bпр\.\s*/gi, "проспект ")
    .replace(/\bпер\.\s*/gi, "переулок ")
    .replace(/\bаг\.\s*/gi, "агрогородок ")
    .replace(/\bд\.\s*(?=\d)/gi, "дом ")
    .replace(/\s+/g, " ")
    .replace(/\s+,/g, ",")
    .trim();
}

function addressParts(card: BelarusTravelCard): {
  street: string | null;
  county: string | null;
  state: string | null;
  city: string | null;
} {
  const raw = card.address ?? "";
  const parts = raw.split(",").map((part) => part.trim()).filter(Boolean);
  const streetName = parts.find((part) => /(?:ул\.|улиц|просп|пр-т|переул|пер\.|шоссе|тракт|площад)/i.test(part)) ?? null;
  const housePart = parts.find((part) => /(?:^|\s)(?:д\.?\s*)?\d+[А-ЯA-Zа-яa-z]?(?:[\/-]\d+[А-ЯA-Zа-яa-z]?)?\s*$/i.test(part)) ?? null;
  const house = raw.match(/(?:^|[,\s])(?:д\.?\s*)?(\d+[А-ЯA-Zа-яa-z]?(?:[\/-]\d+[А-ЯA-Zа-яa-z]?)?)(?=,|\s*$)/i)?.[1] ?? null;
  let street = streetName ? normalizeAddressForQuery(streetName) : null;
  if (street && house && !normalizeComparableText(street).includes(normalizeComparableText(house))) street = `${house} ${street}`;
  else if (!street && housePart && /[А-Яа-яЁёІіЎў]/.test(housePart)) street = normalizeAddressForQuery(housePart);
  const county = parts.find((part) => /район/i.test(part))?.replace(/\s+/g, " ").trim() ?? null;
  return { street, county, state: card.region, city: card.city };
}

function geocodeQueryVariants(card: BelarusTravelCard): string[] {
  const variants = new Set<string>();
  const add = (value: string | null | undefined) => {
    const cleaned = normalizeAddressForQuery(String(value ?? ""));
    if (cleaned.length >= 4) variants.add(cleaned);
  };

  add(card.address);
  if (card.address) add(`${normalizeAddressForQuery(card.address)}, Беларусь`);
  if (card.address && card.city) {
    const compact = card.address
      .split(",")
      .map((part) => part.trim())
      .filter(Boolean)
      .filter((part) => !/\b(?:район|сельсовет)\b/i.test(part))
      .filter((part) => !REGION_MAP.some(([pattern]) => pattern.test(part)));
    add(`${compact.join(", ")}, ${card.city}, ${card.region ?? "Беларусь"}`);
  }
  if (card.city && card.address) {
    const { street } = addressParts(card);
    if (street) add(`${street}, ${card.city}, ${card.region ?? "Беларусь"}`);
  }
  if (card.title && card.city) add(`${card.title}, ${card.city}, ${card.region ?? "Беларусь"}`);
  if (card.title && card.address) add(`${card.title}, ${normalizeAddressForQuery(card.address)}, Беларусь`);
  return [...variants].slice(0, 7);
}

type NominatimRow = { lat?: string; lon?: string; display_name?: string; address?: Record<string, string>; name?: string; type?: string; class?: string };

async function nominatimRequest(params: URLSearchParams, options: { baseUrl?: string; userAgent?: string }): Promise<NominatimRow[]> {
  const geocodeTurn = nominatimGate.then(async () => {
    const wait = nominatimLastStartedAt + 1_100 - Date.now();
    if (wait > 0) await sleep(wait);
    nominatimLastStartedAt = Date.now();
  });
  nominatimGate = geocodeTurn.catch(() => undefined);
  await geocodeTurn;
  const base = (options.baseUrl ?? process.env.NOMINATIM_BASE ?? "https://nominatim.openstreetmap.org").replace(/\/$/, "");
  params.set("format", "jsonv2");
  params.set("addressdetails", "1");
  params.set("countrycodes", "by");
  params.set("limit", "8");
  params.set("accept-language", "ru");
  const url = `${base}/search?${params.toString()}`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12_000);
  try {
    const response = await fetch(url, {
      headers: { "User-Agent": options.userAgent ?? process.env.NOMINATIM_USER_AGENT ?? DEFAULT_AGENT, Accept: "application/json", "Accept-Language": "ru" },
      signal: controller.signal,
    });
    if (!response.ok) return [];
    return await response.json() as NominatimRow[];
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
  }
}

async function nominatimSearch(query: string, options: { baseUrl?: string; userAgent?: string }): Promise<NominatimRow[]> {
  return nominatimRequest(new URLSearchParams({ q: query }), options);
}

async function nominatimStructuredSearch(card: BelarusTravelCard, options: { baseUrl?: string; userAgent?: string }): Promise<NominatimRow[]> {
  const parts = addressParts(card);
  if (!parts.street && !parts.city) return [];
  const params = new URLSearchParams();
  if (parts.street) params.set("street", parts.street);
  if (parts.city) params.set("city", parts.city);
  if (parts.county) params.set("county", parts.county);
  if (parts.state && parts.state !== "Минск") params.set("state", parts.state);
  params.set("country", "Беларусь");
  return nominatimRequest(params, options);
}


type GeoapifyRow = {
  lat?: number;
  lon?: number;
  name?: string;
  formatted?: string;
  country_code?: string;
  state?: string;
  county?: string;
  city?: string;
  municipality?: string;
  village?: string;
  suburb?: string;
  district?: string;
  street?: string;
  housenumber?: string;
  result_type?: string;
  rank?: { confidence?: number; confidence_city_level?: number; confidence_street_level?: number; match_type?: string };
};

type GeoapifyResponse = { results?: GeoapifyRow[] };

function geoapifyComparableRow(row: GeoapifyRow): NominatimRow {
  return {
    lat: row.lat == null ? undefined : String(row.lat),
    lon: row.lon == null ? undefined : String(row.lon),
    name: row.name,
    display_name: row.formatted,
    type: row.result_type,
    address: {
      ...(row.housenumber ? { house_number: row.housenumber } : {}),
      ...(row.street ? { road: row.street } : {}),
      ...(row.city ? { city: row.city } : {}),
      ...(row.village ? { village: row.village } : {}),
      ...(row.municipality ? { municipality: row.municipality } : {}),
      ...(row.suburb ? { suburb: row.suburb } : {}),
      ...(row.district ? { district: row.district } : {}),
      ...(row.county ? { county: row.county } : {}),
      ...(row.state ? { state: row.state } : {}),
    },
  };
}

function geoapifyStreet(card: BelarusTravelCard): string | null {
  const raw = card.address ?? "";
  const segment = raw.split(",").map((part) => part.trim()).find((part) => /(?:ул\.|улиц|просп|пр-т|переул|пер\.|шоссе|тракт|площад)/i.test(part));
  if (!segment) return null;
  return normalizeAddressForQuery(segment)
    .replace(/(?:^|\s)(?:дом\s*)?\d+[А-ЯA-Zа-яa-z]?(?:[\/-]\d+[А-ЯA-Zа-яa-z]?)?\s*$/i, "")
    .replace(/^\d+[А-ЯA-Zа-яa-z]?(?:[\/-]\d+[А-ЯA-Zа-яa-z]?)?\s+/i, "")
    .replace(/^(?:улица|проспект|переулок|шоссе|тракт|площадь)\s+/i, "")
    .replace(/\s+(?:улица|проспект|переулок|шоссе|тракт|площадь)$/i, "")
    .trim() || null;
}

async function geoapifyRequest(params: URLSearchParams, options: { apiKey: string; baseUrl?: string }): Promise<GeoapifyRow[]> {
  const turn = geoapifyGate.then(async () => {
    // Keep the one-shot importer polite even though the free plan allows higher rates.
    const wait = geoapifyLastStartedAt + 220 - Date.now();
    if (wait > 0) await sleep(wait);
    geoapifyLastStartedAt = Date.now();
  });
  geoapifyGate = turn.catch(() => undefined);
  await turn;

  const base = (options.baseUrl ?? process.env.GEOAPIFY_BASE_URL ?? "https://api.geoapify.com").replace(/\/$/, "");
  params.set("format", "json");
  params.set("filter", "countrycode:by");
  params.set("lang", "ru");
  params.set("limit", "8");
  params.set("apiKey", options.apiKey);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12_000);
  try {
    const response = await fetch(`${base}/v1/geocode/search?${params.toString()}`, {
      headers: { Accept: "application/json" },
      signal: controller.signal,
    });
    if (!response.ok) return [];
    const body = await response.json() as GeoapifyResponse;
    return Array.isArray(body.results) ? body.results : [];
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
  }
}

function corePoiTitle(title: string): string {
  return title.split(/\s*:\s*/, 1)[0]!.trim();
}

function geoapifyPoiQueryTitle(title: string): string {
  const core = corePoiTitle(title);
  const quoted = core.match(/[«"“]([^»"”]{3,120})[»"”]/)?.[1]?.trim();
  // A short quoted business/POI name is often indexed better than the editorial title.
  return quoted && quoted.length >= 3 ? quoted : core;
}

function geoapifyRowMatchesTitleLocality(card: BelarusTravelCard, row: GeoapifyRow): boolean {
  const hint = titleLocalityHint(card.title);
  if (!hint) return true;
  const candidateText = [row.name, row.formatted, row.city, row.village, row.municipality, row.county, row.state].filter(Boolean).join(" ");
  return localityHintMatches(hint, candidateText);
}

async function geoapifyBatches(card: BelarusTravelCard, options: { apiKey: string; baseUrl?: string }): Promise<GeoapifyRow[][]> {
  const batches: GeoapifyRow[][] = [];
  const street = geoapifyStreet(card);
  const house = sourceHouseNumber(card.address);

  // IMPORTANT: geocode the postal address first, without the attraction title.
  // Geoapify recommends clean address input; an unknown POI name can make an otherwise
  // valid street/house query miss. The title is only a fallback for weak rural addresses.
  const structured = new URLSearchParams();
  if (house) structured.set("housenumber", house);
  if (street) structured.set("street", street);
  if (card.city) structured.set("city", card.city);
  if (card.region && card.region !== "Минск") structured.set("state", card.region);
  structured.set("country", "Belarus");
  if (house || street || card.city) {
    const structuredRows = await geoapifyRequest(structured, options);
    if (structuredRows.length) batches.push(structuredRows);
  }

  // Free-form fallback is also address-only. This is intentionally different from the old
  // implementation which prefixed the landmark title and reduced address recall.
  const addressText = [card.address ? dedupeAddressSegments(card.address) : null, "Беларусь"].filter(Boolean).join(", ");
  if (addressText.trim().length >= 4) {
    const freeformRows = await geoapifyRequest(new URLSearchParams({ text: addressText }), options);
    if (freeformRows.length) batches.push(freeformRows);
  }

  // Named POI fallback is intentionally separate from address geocoding. It recovers places
  // whose postal address is incomplete or represented differently in the geocoder (common for
  // restaurants, sports complexes and rural tourism objects). The acceptance filter below still
  // requires a strong POI-name/locality match and rejects conflicting house numbers.
  if (card.title) {
    const poiName = geoapifyPoiQueryTitle(card.title);
    const namedText = [poiName, card.city, card.region, "Беларусь"].filter(Boolean).join(", ");
    const namedRows = await geoapifyRequest(new URLSearchParams({ text: namedText }), options);
    if (namedRows.length) batches.push(namedRows);
  }

  return batches.slice(0, 3);
}

type GeocodeEvidence = {
  score: number;
  titleMatches: number;
  addressMatches: number;
  streetMatches: number;
  ruralMatches: number;
  cityMatches: boolean;
  regionMatches: boolean;
  houseMatches: boolean;
  houseSamePrimary: boolean;
  houseConflict: boolean;
  candidateHasHouse: boolean;
  strongAddress: boolean;
};

function normalizeHouseNumber(value: string | null | undefined): string | null {
  const raw = String(value ?? "").toLowerCase().replace(/ё/g, "е").trim();
  if (!raw) return null;
  const compact = raw
    .replace(/(?:корпус|корп\.?|к\.)\s*/gi, "/")
    .replace(/[\s._-]+/g, "")
    .replace(/\\/g, "/");
  const match = compact.match(/(\d+)(?:\/)?([а-яa-z]?\d*[а-яa-z]?)/i);
  return match ? `${match[1]}${match[2] ? `/${match[2]}` : ""}` : null;
}

function primaryHouse(value: string | null): string | null {
  return value?.match(/^\d+/)?.[0] ?? null;
}

function sourceHouseNumber(address: string | null): string | null {
  if (!address) return null;
  const match = address.match(/(?:^|[,\s])(?:д\.?\s*)?(\d+[А-ЯA-Zа-яa-z]?(?:[\/-]\d+[А-ЯA-Zа-яa-z]?)?)(?=,|\s*$)/i)?.[1] ?? null;
  return normalizeHouseNumber(match);
}

function candidateHouseNumber(row: NominatimRow): string | null {
  const direct = row.address?.house_number ?? null;
  if (direct) return normalizeHouseNumber(direct);
  const display = row.display_name ?? "";
  const match = display.match(/(?:^|,\s*)(\d+[А-ЯA-Zа-яa-z]?(?:[\/-](?:к(?:орп(?:ус)?)?\.?\s*)?\d+[А-ЯA-Zа-яa-z]?)?)(?=,|\s|$)/i)?.[1] ?? null;
  return normalizeHouseNumber(match);
}

function tokenMatchesFromSegment(segment: string | null, haystack: string): number {
  if (!segment) return 0;
  const stop = new Set(["улица", "проспект", "переулок", "шоссе", "тракт", "площадь", "сельсовет", "деревня", "агрогородок", "поселок", "район", "область", "дом"]);
  const tokens = [...new Set(normalizeComparableText(segment).split(" ").filter((word) => word.length >= 4 && !stop.has(word) && !/^\d/.test(word)))];
  return tokens.filter((word) => haystack.includes(word)).length;
}

function addressEvidence(card: BelarusTravelCard, row: NominatimRow): GeocodeEvidence {
  const haystack = normalizeComparableText(`${row.name ?? ""} ${row.display_name ?? ""} ${Object.values(row.address ?? {}).join(" ")}`);
  let score = 0;
  const cityMatches = Boolean(card.city && haystack.includes(normalizeComparableText(card.city)));
  if (cityMatches) score += 5;
  const regionName = card.region ? normalizeComparableText(card.region.replace(/ область$/i, "")) : "";
  const regionMatches = Boolean(regionName && haystack.includes(regionName));
  if (regionMatches) score += 2;

  const titleWords = [...new Set(normalizeComparableText(card.title).split(" ").filter((word) => word.length >= 5))];
  const titleMatches = titleWords.filter((word) => haystack.includes(word)).length;
  score += Math.min(6, titleMatches);

  const sourceAddress = normalizeComparableText(card.address ?? "");
  const stop = new Set(["область", "район", "сельсовет", "город", "деревня", "агрогородок", "поселок", "улица", "дом", "минск", "беларусь"]);
  const addressTokens = [...new Set(sourceAddress.split(" ").filter((word) => word.length >= 4 && !stop.has(word) && !/^\d/.test(word)))];
  const addressMatches = addressTokens.filter((word) => haystack.includes(word)).length;
  score += Math.min(8, addressMatches * 2);

  const rawParts = (card.address ?? "").split(",").map((part) => part.trim()).filter(Boolean);
  const streetSegment = rawParts.find((part) => /(?:ул\.|улиц|просп|пр-т|переул|пер\.|шоссе|тракт|площад)/i.test(part)) ?? null;
  const ruralSegments = rawParts.filter((part) => /(?:сельсовет|деревня|агрогородок|пос[её]лок|\bаг\.)/i.test(part));
  const streetMatches = tokenMatchesFromSegment(streetSegment, haystack);
  const ruralMatches = ruralSegments.reduce((sum, segment) => sum + tokenMatchesFromSegment(segment, haystack), 0);
  score += Math.min(4, streetMatches * 2) + Math.min(4, ruralMatches * 2);

  const sourceHouse = sourceHouseNumber(card.address);
  const candidateHouse = candidateHouseNumber(row);
  const candidateHasHouse = Boolean(candidateHouse);
  const houseMatches = Boolean(sourceHouse && candidateHouse && sourceHouse === candidateHouse);
  const houseSamePrimary = Boolean(sourceHouse && candidateHouse && primaryHouse(sourceHouse) === primaryHouse(candidateHouse));
  const houseConflict = Boolean(sourceHouse && candidateHouse && !houseMatches && !houseSamePrimary);
  if (houseMatches) score += 5;
  else if (houseSamePrimary) score += 2;

  const strongAddress = Boolean(sourceHouse && /(?:ул\.|улиц|просп|переул|шоссе|тракт|площад|сельсовет|деревня|агрогородок|пос[её]лок)/i.test(card.address ?? ""));
  return {
    score, titleMatches, addressMatches, streetMatches, ruralMatches, cityMatches, regionMatches,
    houseMatches, houseSamePrimary, houseConflict, candidateHasHouse, strongAddress,
  };
}

function strongGeoapifyPoiNameMatch(card: BelarusTravelCard, row: GeoapifyRow): boolean {
  const candidate = normalizeComparableText(row.name ?? "");
  const title = normalizeComparableText(card.title);
  if (candidate.length < 4 || title.length < 4) return false;
  if (title.includes(candidate) || candidate.includes(title)) return true;

  const stop = new Set(["комплекс", "центр", "гостиница", "ресторан", "кафе", "бар", "охотничий", "физкультурно", "оздоровительный"]);
  const candidateTokens = [...new Set(candidate.split(" ").filter((word) => word.length >= 4 && !stop.has(word)))];
  const titleTokens = new Set(title.split(" ").filter((word) => word.length >= 4 && !stop.has(word)));
  return candidateTokens.some((word) => titleTokens.has(word));
}

function acceptableGeoapifyPoiCandidate(card: BelarusTravelCard, row: GeoapifyRow, evidence: GeocodeEvidence): boolean {
  if (evidence.houseConflict || !strongGeoapifyPoiNameMatch(card, row)) return false;
  if (!geoapifyRowMatchesTitleLocality(card, row)) return false;
  const type = normalizeComparableText(row.result_type ?? "");
  if (["city", "village", "county", "state", "country", "street", "postcode", "district", "suburb"].includes(type)) return false;

  if (card.city) return evidence.cityMatches && (evidence.regionMatches || !card.region || card.region === "Минск");
  return evidence.regionMatches;
}

function acceptableGeocodeCandidate(card: BelarusTravelCard, evidence: GeocodeEvidence): boolean {
  if (evidence.houseConflict) return false;
  if (!evidence.strongAddress) return card.city ? evidence.score >= 5 : evidence.score >= 4;

  // Best case: source and result agree on house number and at least one locality/street clue.
  if (evidence.houseMatches && (evidence.streetMatches > 0 || evidence.ruralMatches > 0 || evidence.cityMatches)) return true;

  // Same primary building number (e.g. 63/2 vs 63/4 or 11 vs 11/1) is acceptable only
  // for a named POI on the same street/in the same city. This keeps nearby-building drift small.
  if (evidence.houseSamePrimary && evidence.cityMatches && evidence.streetMatches > 0 && evidence.titleMatches >= 2) return true;

  // OSM often stores the exact POI but omits house_number. Accept only when the POI name,
  // street and city independently agree. This recovers real urban POIs without accepting
  // a title-only hit somewhere else in the city.
  if (!evidence.candidateHasHouse && evidence.cityMatches && evidence.streetMatches > 0 && evidence.titleMatches >= 2) return true;

  // Rural POIs may not have a house number in OSM. Require exact-ish named POI + rural
  // locality + region so a village centroid is not silently used as the attraction point.
  if (!evidence.candidateHasHouse && evidence.ruralMatches > 0 && evidence.regionMatches && evidence.titleMatches >= 2) return true;

  return false;
}

export async function geocodeBelarusTravelCard(card: BelarusTravelCard, options: {
  enabled?: boolean;
  provider?: "auto" | "geoapify" | "nominatim";
  apiKey?: string;
  baseUrl?: string;
  geoapifyBaseUrl?: string;
  userAgent?: string;
} = {}): Promise<BelarusTravelCard> {
  if (options.enabled === false) return card;
  if (card.latitude != null && card.longitude != null && card.city) return card;

  const geoapifyKey = options.apiKey ?? getBelarusTravelGeoapifyApiKey();
  const provider = options.provider && options.provider !== "auto"
    ? options.provider
    : geoapifyKey
      ? "geoapify"
      : "nominatim";

  if (provider === "geoapify") {
    if (!geoapifyKey) return card;
    const batches = await geoapifyBatches(card, { apiKey: geoapifyKey, baseUrl: options.geoapifyBaseUrl ?? options.baseUrl });
    for (const rows of batches) {
      const candidates = rows
        .filter((row) => row.country_code == null || row.country_code.toLowerCase() === "by")
        .filter((row) => Number.isFinite(Number(row.lat)) && Number.isFinite(Number(row.lon)) && insideBelarus(Number(row.lat), Number(row.lon)))
        .map((row) => {
          const comparable = geoapifyComparableRow(row);
          return { row, comparable, evidence: addressEvidence(card, comparable), confidence: Number(row.rank?.confidence ?? 0) };
        })
        .filter(({ row }) => Boolean(card.city) || !titleLocalityHint(card.title) || geoapifyRowMatchesTitleLocality(card, row))
        .filter(({ row, evidence }) => acceptableGeocodeCandidate(card, evidence) || acceptableGeoapifyPoiCandidate(card, row, evidence))
        .sort((a, b) => (b.evidence.score * 10 + b.confidence) - (a.evidence.score * 10 + a.confidence));
      const best = candidates[0];
      if (!best) continue;
      const hit = best.row;
      const city = card.city || hit.city || hit.village || hit.municipality || null;
      const region = card.region || regionFromAddress(hit.state ?? null) || hit.state || null;
      return {
        ...card,
        latitude: card.latitude ?? Number(hit.lat),
        longitude: card.longitude ?? Number(hit.lon),
        city,
        region,
        geocodingSource: card.geocodingSource ?? "geoapify",
      };
    }
    return card;
  }

  const batches: NominatimRow[][] = [];
  const structured = await nominatimStructuredSearch(card, options);
  if (structured.length) batches.push(structured);
  for (const query of geocodeQueryVariants(card)) {
    const rows = await nominatimSearch(query, options);
    if (rows.length) batches.push(rows);
  }

  for (const rows of batches) {
    const candidates = rows
      .filter((row) => {
        const lat = Number(row.lat); const lng = Number(row.lon);
        return Number.isFinite(lat) && Number.isFinite(lng) && insideBelarus(lat, lng);
      })
      .map((row) => ({ row, evidence: addressEvidence(card, row) }))
      .filter(({ evidence }) => acceptableGeocodeCandidate(card, evidence))
      .sort((a, b) => b.evidence.score - a.evidence.score);
    const best = candidates[0];
    if (!best) continue;

    const hit = best.row;
    const address = hit.address ?? {};
    const city = card.city || address.city || address.town || address.village || address.hamlet || address.municipality || null;
    const region = card.region || regionFromAddress(address.state ?? null) || address.state || null;
    return {
      ...card,
      latitude: card.latitude ?? Number(hit.lat),
      longitude: card.longitude ?? Number(hit.lon),
      city,
      region,
      geocodingSource: card.geocodingSource ?? "nominatim",
    };
  }
  return card;

}
