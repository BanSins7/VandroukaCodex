// Centralized booking URL generators — Yandex Travel, Aviasales, Booking.com, Kiwitaxi
// All URL construction happens here; components only call these functions.

const YANDEX_TRAVEL_ORIGIN = "https://travel.yandex.ru";
/** Belarus-facing schedule host (bus intercity; Travel stopped bus sales in 2025). */
const YANDEX_RASP_ORIGIN = "https://rasp.yandex.by";

// ── IATA city code map ────────────────────────────────────────────────────────
// Keys are city names as they may appear from TravelRoute.destination or user input.

export const CITY_TO_IATA: Record<string, string> = {
  // Belarus
  "Минск": "MSQ",    "Minsk": "MSQ",    "мінск": "MSQ",
  "Брест": "BQT",    "Brest": "BQT",    "брэст": "BQT",
  "Гродно": "GNA",   "Grodno": "GNA",   "гродна": "GNA",
  "Витебск": "VTB",  "Vitebsk": "VTB",  "віцебск": "VTB",
  "Гомель": "GME",   "Gomel": "GME",    "гомель": "GME",
  "Могилев": "MVQ",  "Mogilev": "MVQ",  "магілёў": "MVQ",
  // Nearby destinations without airports resolve to nearest hub
  "Мир": "MSQ",      "Несвиж": "MSQ",   "Коссово": "MSQ",
  "Беловежская пуща": "BQT",
  // Russia
  "Москва": "MOW",          "Moscow": "MOW",
  "Санкт-Петербург": "LED", "Петербург": "LED",
  "Saint Petersburg": "LED", "St Petersburg": "LED",
  "Калининград": "KGD",     "Kaliningrad": "KGD",
  "Краснодар": "KRR",       "Krasnodar": "KRR",
  "Сочи": "AER",            "Sochi": "AER",
  "Екатеринбург": "SVX",    "Yekaterinburg": "SVX",
  "Новосибирск": "OVB",     "Novosibirsk": "OVB",
  "Казань": "KZN",          "Kazan": "KZN",
  "Самара": "KUF",          "Samara": "KUF",
  "Уфа": "UFA",             "Ufa": "UFA",
  // Europe
  "Варшава": "WAW",    "Warsaw": "WAW",
  "Берлин": "BER",     "Berlin": "BER",
  "Вильнюс": "VNO",   "Vilnius": "VNO",
  "Рига": "RIX",       "Riga": "RIX",
  "Таллин": "TLL",     "Tallinn": "TLL",
  "Прага": "PRG",      "Prague": "PRG",
  "Вена": "VIE",       "Vienna": "VIE",
  "Лондон": "LON",     "London": "LON",
  "Париж": "PAR",      "Paris": "PAR",
  "Рим": "ROM",        "Rome": "ROM",
  "Барселона": "BCN",  "Barcelona": "BCN",
  "Мадрид": "MAD",     "Madrid": "MAD",
  "Амстердам": "AMS",  "Amsterdam": "AMS",
  "Брюссель": "BRU",   "Brussels": "BRU",
  "Франкфурт": "FRA",  "Frankfurt": "FRA",
  "Мюнхен": "MUC",     "Munich": "MUC",
  "Стокгольм": "STO",  "Stockholm": "STO",
  "Хельсинки": "HEL",  "Helsinki": "HEL",
  "Копенгаген": "CPH", "Copenhagen": "CPH",
  "Осло": "OSL",       "Oslo": "OSL",
  "Дублин": "DUB",     "Dublin": "DUB",
  "Лиссабон": "LIS",   "Lisbon": "LIS",
  "Киев": "IEV",       "Київ": "IEV",    "Kyiv": "IEV", "Kiev": "IEV",
  "Анкара": "ANK",     "Ankara": "ANK",
  "Стамбул": "IST",    "Istanbul": "IST",
  "Афины": "ATH",      "Athens": "ATH",
  "Анталия": "AYT",    "Antalya": "AYT",
  "Бухарест": "BUH",   "Bucharest": "BUH",
  "София": "SOF",      "Sofia": "SOF",
  "Братислава": "BTS", "Bratislava": "BTS",
  "Будапешт": "BUD",   "Budapest": "BUD",
  "Загреб": "ZAG",     "Zagreb": "ZAG",
  "Белград": "BEG",    "Belgrade": "BEG",
  "Тирана": "TIA",     "Tirana": "TIA",
  "Кишинёв": "KIV",    "Chisinau": "KIV",
  "Тбилиси": "TBS",    "Tbilisi": "TBS",
  "Ереван": "EVN",     "Yerevan": "EVN",
  "Баку": "GYD",       "Baku": "GYD",
  // Middle East & Asia
  "Дубай": "DXB",      "Dubai": "DXB",
  "Абу-Даби": "AUH",   "Abu Dhabi": "AUH",
  "Бангкок": "BKK",    "Bangkok": "BKK",
  "Токио": "TYO",      "Tokyo": "TYO",
  "Пекин": "BJS",      "Beijing": "BJS",
  "Шанхай": "SHA",     "Shanghai": "SHA",
  "Дели": "DEL",       "Delhi": "DEL",
  "Мумбаи": "BOM",     "Mumbai": "BOM",
  "Сингапур": "SIN",   "Singapore": "SIN",
  // Americas
  "Нью-Йорк": "NYC",         "New York": "NYC",
  "Лос-Анджелес": "LAX",     "Los Angeles": "LAX",
  "Майами": "MIA",            "Miami": "MIA",
  "Торонто": "YYZ",           "Toronto": "YYZ",
  "Монреаль": "YMQ",          "Montreal": "YMQ",
};

const IATA_RE = /^[A-Z]{3}$/;
const YANDEX_SLUG_RE = /^[a-z][a-z0-9-]*$/;
const STATION_WORD_RE =
  /\b(vokzal|avtovokzal|avtostanciya|station|railway|zhd|jd|central|centr|terminal)\b/i;

/** Slugs used in travel.yandex.ru/trains/{from}--{to}/ and rasp.yandex.by/bus/... */
const CITY_TO_YANDEX_SLUG: Record<string, string> = {
  // Belarus
  "Минск": "minsk", "Minsk": "minsk", "мінск": "minsk",
  "Брест": "brest", "Brest": "brest", "брэст": "brest",
  "Гродно": "grodno", "Grodno": "grodno", "гродна": "grodno",
  "Витебск": "vitebsk", "Vitebsk": "vitebsk", "віцебск": "vitebsk",
  "Гомель": "gomel", "Gomel": "gomel", "гомель": "gomel",
  "Могилев": "mogilev", "Mogilev": "mogilev", "магілёў": "mogilev",
  "Могилёв": "mogilev", "Мир": "mir", "Mir": "mir",
  "Несвиж": "nesvizh", "Nesvizh": "nesvizh",
  "Барановичи": "baranovichi", "Baranovichi": "baranovichi",
  "Орша": "orsha", "Orsha": "orsha",
  "Молодечно": "molodechno", "Molodechno": "molodechno",
  "Заславль": "zaslavl", "Zaslavl": "zaslavl",
  "Слуцк": "slutsk", "Slutsk": "slutsk",
  "Солигорск": "salihorsk", "Salihorsk": "salihorsk",
  // Curated Belarus bus hubs (verified rasp.yandex.by slugs on 2026-07-04 via
  // busTransportNodes.ts). Without these the bus URL builder returned null
  // and segments fell back to "schedule-help" with no usable primary link.
  "Дзержинск": "dzerzhinsk", "Dzerzhinsk": "dzerzhinsk",
  "Дзяржынск": "dzerzhinsk",
  "Новогрудок": "novogrudok", "Novogrudok": "novogrudok",
  "Навагрудак": "novogrudok",
  "Кореличи": "korelichi", "Korelichi": "korelichi",
  "Карэлічы": "korelichi", "Karelichy": "korelichi",
  "Берёза": "bereza", "Bereza": "bereza",
  "Бяроза": "bereza", "Byarosa": "bereza",
  "Дрогичин": "drogichin", "Drogichin": "drogichin",
  "Драгічын": "drogichin", "Drohiczyn": "drogichin",
  "Иваново": "ivanovo", "Ivanovo": "ivanovo",
  "Іванава": "ivanovo", "Ivanava": "ivanovo",
  "Пинск": "pinsk", "Pinsk": "pinsk",
  "Пінск": "pinsk",
  // Russia & neighbours
  "Москва": "moscow", "Moscow": "moscow",
  "Санкт-Петербург": "saint-petersburg", "Петербург": "saint-petersburg",
  "Saint Petersburg": "saint-petersburg", "St Petersburg": "saint-petersburg",
  "Калининград": "kaliningrad", "Kaliningrad": "kaliningrad",
  "Смоленск": "smolensk", "Smolensk": "smolensk",
  "Кинешма": "kineshma", "Kineshma": "kineshma",
  // Europe
  "Варшава": "warsaw", "Warsaw": "warsaw",
  "Вильнюс": "vilnius", "Vilnius": "vilnius",
  "Рига": "riga", "Riga": "riga",
  "Киев": "kiev", "Київ": "kiev", "Kyiv": "kiev", "Kiev": "kiev",
};

const STOP_TO_YANDEX_SLUG: Record<string, string> = {
  "минск, центральный автовокзал": "minsk",
  "минское шоссе-1": "minsk",
  "брест, автовокзал": "brest",
  "гродно, автовокзал": "grodno",
  "витебск, автовокзал": "vitebsk",
  "гомель, автовокзал": "gomel",
  "могилев, автовокзал": "mogilev",
  "могилёв, автовокзал": "mogilev",
  "мир, автостанция": "mir",
  "несвиж, автостанция": "nesvizh",
  "барановичи, автовокзал": "baranovichi",
  "орша, автовокзал": "orsha",
  "молодечно, автостанция": "molodechno",
  "заславль": "zaslavl",
  "слуцк, автостанция": "slutsk",
  "солигорск, автовокзал": "salihorsk",
  "кинешма, брест-литовская": "kineshma",
};

const YANDEX_SLUG_ALIASES: Record<string, string> = {
  "minsk-vokzal": "minsk",
  "minsk-avtovokzal": "minsk",
  "minsk-centralnyy-avtovokzal": "minsk",
  "minsk-central-railway-station": "minsk",
  "minsk-passazhirsky": "minsk",
  "brest-vokzal": "brest",
  "brest-avtovokzal": "brest",
  "brest-central": "brest",
  "grodno-vokzal": "grodno",
  "grodno-avtovokzal": "grodno",
  "vitebsk-vokzal": "vitebsk",
  "vitebsk-avtovokzal": "vitebsk",
  "gomel-vokzal": "gomel",
  "gomel-avtovokzal": "gomel",
  "mogilev-vokzal": "mogilev",
  "mogilev-avtovokzal": "mogilev",
};

export function resolveIATA(input: string | undefined, fallback = "MSQ"): string {
  if (!input?.trim()) return fallback;
  const trimmed = input.trim();
  if (IATA_RE.test(trimmed)) return trimmed;
  const lower = trimmed.toLowerCase();
  const match = Object.entries(CITY_TO_IATA).find(
    ([key]) => key.toLowerCase() === lower
  );
  return match ? match[1] : (CITY_TO_IATA[trimmed] ?? fallback);
}

function isValidDate(date: string | undefined): date is string {
  if (!date) return false;
  return /^\d{4}-\d{2}-\d{2}$/.test(date) && !isNaN(Date.parse(date));
}

function clamp(n: number, min: number, max: number) {
  return Math.max(min, Math.min(max, n));
}

// ── Types ─────────────────────────────────────────────────────────────────────

export interface FlightBookingParams {
  /** Departure city or IATA code (default: Минск / MSQ) */
  origin?: string;
  /** Arrival city or IATA code — required */
  destination: string;
  /** Departure date YYYY-MM-DD */
  departDate?: string;
  /** Return date YYYY-MM-DD — triggers round-trip search */
  returnDate?: string;
  /** Number of adult passengers (1–9, default 1) */
  adults?: number;
  /** Number of children (default 0) */
  children?: number;
  /** Number of infants (default 0) */
  infants?: number;
}

export interface HotelBookingParams {
  /** City name to search in — required */
  city: string;
  /** Check-in date YYYY-MM-DD */
  checkIn?: string;
  /** Check-out date YYYY-MM-DD */
  checkOut?: string;
  /** Number of adult guests (default 2) */
  guests?: number;
  /** Number of rooms (default 1) */
  rooms?: number;
}

export interface TransferBookingParams {
  /** Pick-up point (city, airport, hotel name) */
  from: string;
  /** Drop-off point */
  to: string;
  /** i18n locale code ("ru" | "en" | "be" | "zh") */
  locale?: string;
}

export type TransportBookingMode = "flight" | "train" | "bus";

export interface TransportBookingParams {
  mode: TransportBookingMode;
  from: string;
  to: string;
  departDate?: string;
  returnDate?: string;
  passengers?: number;
}

/** Preferred English display name for booking-site URLs (Google Flights, Rome2rio, etc.). */
const IATA_TO_DISPLAY: Record<string, string> = {
  MSQ: "Minsk", BQT: "Brest", GNA: "Grodno", VTB: "Vitebsk", GME: "Gomel", MVQ: "Mogilev",
  WAW: "Warsaw", MOW: "Moscow", LED: "Saint Petersburg", BER: "Berlin", VNO: "Vilnius",
  RIX: "Riga", TLL: "Tallinn", PRG: "Prague", VIE: "Vienna", LON: "London", PAR: "Paris",
};

function resolveCityDisplayName(input: string): string {
  const trimmed = input.trim();
  if (!trimmed) return "";

  if (IATA_RE.test(trimmed)) {
    const upper = trimmed.toUpperCase();
    if (IATA_TO_DISPLAY[upper]) return IATA_TO_DISPLAY[upper];
    const english = Object.entries(CITY_TO_IATA).find(
      ([key, code]) => code === upper && /^[A-Za-z]/.test(key)
    );
    if (english) return english[0];
    return upper;
  }

  const lower = trimmed.toLowerCase();
  const alias: Record<string, string> = {
    минск: "Minsk", minsk: "Minsk",
    брест: "Brest", brest: "Brest",
    гродно: "Grodno", grodno: "Grodno",
    варшава: "Warsaw", warsaw: "Warsaw",
    москва: "Moscow", moscow: "Moscow",
  };
  if (alias[lower]) return alias[lower];

  return trimmed;
}

/** Skip past/invalid dates — search sites ignore stale dates. */
function coerceBookableDate(date: string | undefined): string | undefined {
  if (!isValidDate(date)) return undefined;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const parsed = new Date(`${date}T00:00:00`);
  if (parsed < today) return undefined;
  return date;
}

function normalizeStationText(input: string): string {
  return input
    .trim()
    .toLowerCase()
    .replace(/ё/g, "е")
    .replace(/[()]/g, " ")
    .replace(/[,_]+/g, " ")
    .replace(/\s+/g, " ");
}

function citySlugFromStationishInput(normalized: string): string | null {
  const slugAlias = YANDEX_SLUG_ALIASES[normalized.replace(/\s+/g, "-")];
  if (slugAlias) return slugAlias;

  const stationish =
    STATION_WORD_RE.test(normalized) ||
    /(вокзал|автовокзал|автостанц|станц|ж\/д|жд|центральн)/i.test(normalized);
  if (!stationish) return null;

  const cityMatch = Object.entries(CITY_TO_YANDEX_SLUG).find(([city, slug]) => {
    const key = city.toLowerCase().replace(/ё/g, "е");
    return normalized.includes(key) || normalized.includes(slug);
  });
  return cityMatch?.[1] ?? null;
}

function resolveYandexSlug(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;

  const direct = CITY_TO_YANDEX_SLUG[trimmed];
  if (direct) return direct;

  const lower = normalizeStationText(trimmed);
  const stopSlug = STOP_TO_YANDEX_SLUG[lower];
  if (stopSlug) return stopSlug;

  const stationCitySlug = citySlugFromStationishInput(lower);
  if (stationCitySlug) return stationCitySlug;

  const match = Object.entries(CITY_TO_YANDEX_SLUG).find(
    ([key]) => key.toLowerCase().replace(/ё/g, "е") === lower
  );
  if (match) return match[1];

  const containedMatch = Object.entries(CITY_TO_YANDEX_SLUG).find(([key]) => {
    const normalizedKey = key.toLowerCase().replace(/ё/g, "е");
    return normalizedKey.length >= 4 && lower.includes(normalizedKey);
  });
  if (containedMatch) return containedMatch[1];

  if (IATA_RE.test(trimmed)) {
    const iata = trimmed.toUpperCase();
    const cityEntry = Object.entries(CITY_TO_IATA).find(([, code]) => code === iata);
    if (cityEntry) {
      const slug = CITY_TO_YANDEX_SLUG[cityEntry[0]];
      if (slug) return slug;
    }
  }

  if (YANDEX_SLUG_RE.test(trimmed) && !STATION_WORD_RE.test(trimmed)) return trimmed;

  return null;
}

/** Yandex Travel avia — route landing pages ( /avia/search/ returns 404 ). */
function generateYandexAviaUrl(
  from: string,
  to: string,
  departDate?: string,
  returnDate?: string,
  passengers = 1
): string | null {
  const originIata = resolveIATA(from, "");
  const destIata = resolveIATA(to, "");
  if (!originIata || !destIata || originIata === destIata) return null;

  const fromSlug = resolveYandexSlug(from);
  const toSlug = resolveYandexSlug(to);

  const p = new URLSearchParams();
  const when = coerceBookableDate(departDate);
  const bookableReturn = coerceBookableDate(returnDate);
  const pax = clamp(passengers, 1, 9);
  if (when) p.set("when", when);
  if (bookableReturn) p.set("return_date", bookableReturn);
  if (pax > 1) p.set("adult_seats", String(pax));

  const qs = p.toString();
  const suffix = qs ? `?${qs}` : "";

  if (fromSlug && toSlug) {
    return `${YANDEX_TRAVEL_ORIGIN}/avia/routes/${fromSlug}--${toSlug}/${suffix}`;
  }

  // Fallback: main avia form with IATA codes
  const fallback = new URLSearchParams({
    from: originIata,
    to: destIata,
    adult_seats: String(pax),
  });
  if (when) fallback.set("departure", when);
  if (bookableReturn) fallback.set("return_date", bookableReturn);

  return `${YANDEX_TRAVEL_ORIGIN}/avia/?${fallback.toString()}`;
}

/**
 * Yandex Travel trains — public route page generation only when both city slugs
 * are firmly known and differ. Otherwise no link is built (server-side Yandex
 * Rasp resolver + /api/transport/yandex/route is the source of schedule data).
 * Never builds travel.yandex.ru/trains/search/ with fromName/toName attraction
 * names — that produces nonsense links ("attraction X → attraction Y").
 */
function generateYandexTrainUrl(
  from: string,
  to: string,
  departDate?: string,
  returnDate?: string,
  passengers = 1
): string | null {
  const fromSlug = resolveYandexSlug(from);
  const toSlug = resolveYandexSlug(to);
  if (!fromSlug || !toSlug || fromSlug === toSlug) return null;

  const when = coerceBookableDate(departDate);
  const bookableReturn = coerceBookableDate(returnDate);
  const pax = clamp(passengers, 1, 9);

  const p = new URLSearchParams();
  if (when) p.set("when", when);
  if (bookableReturn) p.set("return_date", bookableReturn);
  if (pax > 1) p.set("adult_seats", String(pax));
  const qs = p.toString();
  return `${YANDEX_TRAVEL_ORIGIN}/trains/${fromSlug}--${toSlug}/${qs ? `?${qs}` : ""}`;
}

function generateYandexTrainSearchFallback(
  from: string,
  to: string,
  departDate?: string,
  returnDate?: string,
  passengers = 1
): string {
  const p = new URLSearchParams({
    fromName: from.trim(),
    toName: to.trim(),
  });
  const when = coerceBookableDate(departDate);
  const bookableReturn = coerceBookableDate(returnDate);
  const pax = clamp(passengers, 1, 9);
  if (when) p.set("when", when);
  if (bookableReturn) p.set("return_date", bookableReturn);
  if (pax > 1) p.set("adult_seats", String(pax));
  return `${YANDEX_TRAVEL_ORIGIN}/trains/?${p.toString()}`;
}

/**
 * Yandex Rasp buses (BY). Travel stopped intercity bus sales; schedule + purchase links live on Rasp.
 */
function generateYandexBusUrl(from: string, to: string, departDate?: string): string | null {
  const fromSlug = resolveYandexSlug(from);
  const toSlug = resolveYandexSlug(to);
  if (!fromSlug || !toSlug || fromSlug === toSlug) return null;

  const p = new URLSearchParams();
  const when = coerceBookableDate(departDate);
  if (when) p.set("when", when);

  const qs = p.toString();
  return `${YANDEX_RASP_ORIGIN}/bus/${fromSlug}--${toSlug}/${qs ? `?${qs}` : ""}`;
}

function generateYandexBusSearchFallback(from: string, to: string, departDate?: string): string {
  const p = new URLSearchParams({
    fromName: from.trim(),
    toName: to.trim(),
  });
  const when = coerceBookableDate(departDate);
  if (when) p.set("when", when);
  return `${YANDEX_RASP_ORIGIN}/search/?${p.toString()}`;
}

/** Google Flights — fallback when Yandex avia URL cannot be built. */
function generateGoogleFlightsUrl(
  from: string,
  to: string,
  departDate?: string,
  returnDate?: string,
  passengers = 1
): string | null {
  const origin = resolveIATA(from, "") || resolveCityDisplayName(from);
  const dest = resolveIATA(to, "") || resolveCityDisplayName(to);
  if (!origin || !dest || origin === dest) return null;

  const parts = [`Flights from ${origin} to ${dest}`];
  const when = coerceBookableDate(departDate);
  const bookableReturn = coerceBookableDate(returnDate);

  if (when) {
    parts.push(`on ${when}`);
    if (bookableReturn) parts.push(`returning ${bookableReturn}`);
  } else if (!bookableReturn) {
    parts.push("one way");
  }

  const pax = clamp(passengers, 1, 9);
  if (pax > 1) parts.push(`${pax} passengers`);

  return `https://www.google.com/travel/flights?q=${encodeURIComponent(parts.join(" "))}`;
}

// ── Generators ────────────────────────────────────────────────────────────────

/**
 * Generates an Aviasales search URL.
 * Uses the new search.aviasales.com/flights/ format with proper query params.
 * Returns null if the URL cannot be constructed (invalid destination).
 */
export function generateFlightBookingUrl(params: FlightBookingParams): string | null {
  const {
    origin,
    destination,
    departDate,
    returnDate,
    adults = 1,
    children = 0,
    infants = 0,
  } = params;

  if (!destination?.trim()) {
    console.warn("[booking] generateFlightBookingUrl: destination is required");
    return null;
  }

  const originIATA = resolveIATA(origin ?? "Минск", "MSQ");
  const destIATA = resolveIATA(destination, "");

  if (!destIATA) {
    console.warn("[booking] generateFlightBookingUrl: cannot resolve destination IATA for", destination);
    return null;
  }

  if (originIATA === destIATA) {
    console.warn("[booking] generateFlightBookingUrl: origin and destination are the same:", originIATA);
    return null;
  }

  const adultCount = clamp(adults, 1, 9);
  const childCount = clamp(children, 0, 9 - adultCount);
  const infantCount = clamp(infants, 0, adultCount);

  const p = new URLSearchParams({
    origin_iata: originIATA,
    destination_iata: destIATA,
    adults: String(adultCount),
    children: String(childCount),
    infants: String(infantCount),
    trip_class: "0",
  });

  if (isValidDate(departDate)) p.set("depart_date", departDate);
  if (isValidDate(returnDate)) p.set("return_date", returnDate);

  return `https://search.aviasales.com/flights/?${p.toString()}`;
}

/**
 * Generates a Booking.com city search URL.
 * Uses searchresults.html with proper query params.
 * Returns null if city is missing.
 */
export function generateHotelBookingUrl(params: HotelBookingParams): string | null {
  const { city, checkIn, checkOut, guests = 2, rooms = 1 } = params;

  if (!city?.trim()) {
    console.warn("[booking] generateHotelBookingUrl: city is required");
    return null;
  }

  const p = new URLSearchParams({
    ss: city.trim(),
    no_rooms: String(clamp(rooms, 1, 30)),
    group_adults: String(clamp(guests, 1, 30)),
  });

  if (isValidDate(checkIn)) p.set("checkin", checkIn);
  if (isValidDate(checkOut)) p.set("checkout", checkOut);

  return `https://www.booking.com/searchresults.html?${p.toString()}`;
}

/**
 * Generates a Kiwitaxi transfer deeplink.
 *
 * Root-cause fix (research on the live site):
 *   `https://kiwitaxi.com/<lang>/search?from=...&to=...` returns HTTP 404,
 *   and no other from→to deeplink pattern (`/en/transfers/<city>`,
 *   `/en/transfer/<from>-to-<to>`, `/en/taxi/<...>`) renders anything but the
 *   generic landing page. So we MUST NOT append raw `from=` / `to=` query
 *   params.
 *
 * The real implementation lives in `@/lib/kiwitaxiTransfer` and only ever
 * emits the language-root landing page (`https://kiwitaxi.com/<lang>`);
 * the user types their specific route in the on-site booking widget.
 *
 * Returns null if `from` or `to` is missing (matches the old guard).
 */
export function generateTransferBookingUrl(params: TransferBookingParams): string | null {
  const { from, to, locale } = params;
  if (!from?.trim() || !to?.trim()) {
    console.warn("[booking] generateTransferBookingUrl: both from and to are required", { from, to });
    return null;
  }

  const langSegment = locale === "ru" ? "/ru" : "/en";
  return `https://kiwitaxi.com${langSegment}`;
}

/**
 * Browser-reliable booking search URLs by transport mode (Belarus-first):
 * - Flights / trains → Яндекс Путешествия
 * - Buses → Яндекс Расписания (расписание и покупка; Travel закрыл автобусы)
 */
export function generateTransportBookingUrl(params: TransportBookingParams): string | null {
  const { mode, from, to, departDate, returnDate, passengers = 1 } = params;

  if (!from?.trim() || !to?.trim()) {
    console.warn("[booking] generateTransportBookingUrl: from and to are required");
    return null;
  }

  if (mode === "flight") {
    const yandex = generateYandexAviaUrl(from, to, departDate, returnDate, passengers);
    if (yandex) return yandex;
    const google = generateGoogleFlightsUrl(from, to, departDate, returnDate, passengers);
    if (google) return google;
    return generateFlightBookingUrl({
      origin: from,
      destination: to,
      departDate,
      returnDate,
      adults: passengers,
    });
  }

  if (mode === "train") {
    return (
      generateYandexTrainUrl(from, to, departDate, returnDate, passengers) ??
      generateYandexTrainSearchFallback(from, to, departDate, returnDate, passengers)
    );
  }

  return generateYandexBusUrl(from, to, departDate) ?? generateYandexBusSearchFallback(from, to, departDate);
}

export type TransportBookingProvider = "yandex-travel" | "yandex-rasp" | "google-flights" | "aviasales";

export function transportBookingProvider(mode: TransportBookingMode): TransportBookingProvider {
  if (mode === "bus") return "yandex-rasp";
  return "yandex-travel";
}

type LocaleBucket = "en" | "zh" | "be" | "ru";

function resolveLocaleBucket(locale: string): LocaleBucket {
  if (locale.startsWith("en")) return "en";
  if (locale.startsWith("zh")) return "zh";
  if (locale.startsWith("be")) return "be";
  return "ru";
}

export function transportBookingProviderLabel(mode: TransportBookingMode, locale = "ru"): string {
  const bucket = resolveLocaleBucket(locale);
  const provider = transportBookingProvider(mode);
  const labels: Record<TransportBookingProvider, Record<LocaleBucket, string>> = {
    "yandex-travel": {
      ru: "Яндекс Путешествия",
      en: "Yandex Travel",
      zh: "Yandex 旅行",
      be: "Яндекс Падарожжы",
    },
    "yandex-rasp": {
      ru: "Яндекс Расписания",
      en: "Yandex Schedules",
      zh: "Yandex 时刻表",
      be: "Яндекс Расклад",
    },
    "google-flights": {
      ru: "Google Flights",
      en: "Google Flights",
      zh: "Google Flights",
      be: "Google Flights",
    },
    aviasales: {
      ru: "Aviasales",
      en: "Aviasales",
      zh: "Aviasales",
      be: "Aviasales",
    },
  };
  return labels[provider][bucket];
}

/** Shorter label for modal buttons and tight layouts. */
export function transportBookingProviderShortLabel(mode: TransportBookingMode, locale = "ru"): string {
  const bucket = resolveLocaleBucket(locale);
  const provider = transportBookingProvider(mode);
  const labels: Record<TransportBookingProvider, Record<LocaleBucket, string>> = {
    "yandex-travel": {
      ru: "Яндекс",
      en: "Yandex",
      zh: "Yandex",
      be: "Яндекс",
    },
    "yandex-rasp": {
      ru: "Расписания",
      en: "Schedules",
      zh: "时刻表",
      be: "Расклад",
    },
    "google-flights": {
      ru: "Google Flights",
      en: "Google Flights",
      zh: "Google Flights",
      be: "Google Flights",
    },
    aviasales: {
      ru: "Aviasales",
      en: "Aviasales",
      zh: "Aviasales",
      be: "Aviasales",
    },
  };
  return labels[provider][bucket];
}

/** Dev helper — logs and validates demo-route URL shapes. */
export function verifyTransportBookingUrls(): { ok: boolean; urls: Record<string, string | null> } {
  const cases: Record<string, TransportBookingParams> = {
    "flight-waw-msq-oneway": {
      mode: "flight", from: "WAW", to: "MSQ", departDate: "2026-08-08", passengers: 1,
    },
    "flight-waw-msq-round": {
      mode: "flight", from: "WAW", to: "MSQ", departDate: "2026-08-08", returnDate: "2026-08-24", passengers: 1,
    },
    "train-minsk-brest": {
      mode: "train", from: "Minsk", to: "Brest", departDate: "2026-08-17", passengers: 1,
    },
    "bus-minsk-grodno": {
      mode: "bus", from: "Minsk", to: "Grodno", departDate: "2026-08-18", passengers: 1,
    },
  };

  const urls = Object.fromEntries(
    Object.entries(cases).map(([key, params]) => [key, generateTransportBookingUrl(params)])
  );

  const ok = Object.entries(urls).every(([key, url]) => {
    if (!url) return false;
    try {
      const parsed = new URL(url);
      if (key.startsWith("flight")) {
        return parsed.hostname === "travel.yandex.ru" && parsed.pathname.startsWith("/avia/");
      }
      if (key.startsWith("train")) {
        return parsed.hostname === "travel.yandex.ru" && parsed.pathname.startsWith("/trains/") && !parsed.pathname.includes("/search/");
      }
      if (key.startsWith("bus")) {
        return parsed.hostname === "rasp.yandex.by" && parsed.pathname.startsWith("/bus/");
      }
      return false;
    } catch {
      return false;
    }
  })
    && urls["flight-waw-msq-oneway"]?.includes("warsaw--minsk")
    && (urls["flight-waw-msq-oneway"]?.includes("when=2026-08-08") || urls["flight-waw-msq-oneway"]?.endsWith("warsaw--minsk/"))
    && (urls["flight-waw-msq-round"]?.includes("return_date=2026-08-24") || urls["flight-waw-msq-round"]?.endsWith("warsaw--minsk/"))
    && urls["train-minsk-brest"]?.includes("minsk--brest");

  if (typeof console !== "undefined") {
    console.info("[booking] verifyTransportBookingUrls:", ok ? "OK" : "FAIL", urls);
  }

  return { ok, urls };
}

export function transportModeLabel(mode: TransportBookingMode, locale = "ru"): string {
  const labels: Record<TransportBookingMode, Record<string, string>> = {
    flight: { ru: "Самолёт", en: "Flight" },
    train: { ru: "Поезд", en: "Train" },
    bus: { ru: "Автобус", en: "Bus" },
  };
  return labels[mode][locale.startsWith("en") ? "en" : "ru"] ?? labels[mode].ru;
}
