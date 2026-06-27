// Centralized booking URL generators — Aviasales, Booking.com, Kiwitaxi
// All URL construction happens here; components only call these functions.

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

function resolveIATA(input: string | undefined, fallback = "MSQ"): string {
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

/** Resolve endpoint for Google Flights — prefer IATA, fall back to display name. */
function resolveFlightEndpoint(input: string): string {
  const trimmed = input.trim();
  if (!trimmed) return "";
  if (IATA_RE.test(trimmed)) return trimmed.toUpperCase();
  const iata = resolveIATA(trimmed, "");
  if (iata) return iata;
  return resolveCityDisplayName(trimmed) || trimmed;
}

/** Google Flights natural-language search (IATA + dates + passengers). */
function generateGoogleFlightsUrl(
  from: string,
  to: string,
  departDate?: string,
  returnDate?: string,
  passengers = 1
): string | null {
  const origin = resolveFlightEndpoint(from);
  const dest = resolveFlightEndpoint(to);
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

/** Rome2rio route map — trains, buses, and intercity ground transport. */
function generateRome2rioUrl(from: string, to: string): string {
  const origin = resolveCityDisplayName(from) || from.trim();
  const dest = resolveCityDisplayName(to) || to.trim();
  return `https://www.rome2rio.com/map/${encodeURIComponent(origin)}/${encodeURIComponent(dest)}`;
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
 * Generates a Kiwitaxi transfer search URL.
 * Note: Kiwitaxi deeplinks only support from/to — date and passengers
 * are set by the user on the Kiwitaxi page itself.
 * Returns null if from or to is missing.
 */
export function generateTransferBookingUrl(params: TransferBookingParams): string | null {
  const { from, to, locale } = params;

  if (!from?.trim() || !to?.trim()) {
    console.warn("[booking] generateTransferBookingUrl: both from and to are required", { from, to });
    return null;
  }

  const langSegment = locale === "en" || locale === "zh" ? "/en" : "/ru";

  const p = new URLSearchParams({
    from: from.trim(),
    to: to.trim(),
  });

  return `https://kiwitaxi.com${langSegment}/search?${p.toString()}`;
}

/**
 * Browser-reliable booking search URLs by transport mode:
 * - Flights → Google Flights (IATA + dates), Aviasales fallback
 * - Trains / buses → Rome2rio route map
 */
export function generateTransportBookingUrl(params: TransportBookingParams): string | null {
  const { mode, from, to, departDate, returnDate, passengers = 1 } = params;

  if (!from?.trim() || !to?.trim()) {
    console.warn("[booking] generateTransportBookingUrl: from and to are required");
    return null;
  }

  if (mode === "flight") {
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

  return generateRome2rioUrl(from, to);
}

export type TransportBookingProvider = "google-flights" | "aviasales" | "rome2rio";

export function transportBookingProvider(mode: TransportBookingMode): TransportBookingProvider {
  if (mode === "flight") return "google-flights";
  return "rome2rio";
}

export function transportBookingProviderLabel(mode: TransportBookingMode, locale = "ru"): string {
  const en = locale.startsWith("en");
  const provider = transportBookingProvider(mode);
  const labels: Record<TransportBookingProvider, { ru: string; en: string }> = {
    "google-flights": { ru: "Google Flights", en: "Google Flights" },
    aviasales: { ru: "Aviasales", en: "Aviasales" },
    rome2rio: { ru: "Rome2rio", en: "Rome2rio" },
  };
  return labels[provider][en ? "en" : "ru"];
}

/** Dev helper — logs and validates demo-route URL shapes. */
export function verifyTransportBookingUrls(): { ok: boolean; urls: Record<string, string | null> } {
  const cases: Record<string, TransportBookingParams> = {
    "flight-waw-msq-oneway": {
      mode: "flight", from: "WAW", to: "MSQ", departDate: "2026-07-08", passengers: 1,
    },
    "flight-waw-msq-round": {
      mode: "flight", from: "WAW", to: "MSQ", departDate: "2026-07-08", returnDate: "2026-07-24", passengers: 1,
    },
    "train-minsk-brest": {
      mode: "train", from: "Minsk", to: "Brest", departDate: "2026-07-17", passengers: 1,
    },
    "bus-minsk-grodno": {
      mode: "bus", from: "Minsk", to: "Grodno", departDate: "2026-07-18", passengers: 1,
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
        return parsed.hostname === "www.google.com" && parsed.pathname.startsWith("/travel/flights");
      }
      if (key.startsWith("train") || key.startsWith("bus")) {
        return parsed.hostname === "www.rome2rio.com" && parsed.pathname.startsWith("/map/");
      }
      return false;
    } catch {
      return false;
    }
  })
    && urls["flight-waw-msq-oneway"]?.includes("WAW")
    && urls["flight-waw-msq-oneway"]?.includes("MSQ")
    && urls["flight-waw-msq-oneway"]?.includes("2026-07-08")
    && urls["flight-waw-msq-round"]?.includes("returning")
    && urls["train-minsk-brest"]?.includes("Minsk")
    && urls["bus-minsk-grodno"]?.includes("Grodno");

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
