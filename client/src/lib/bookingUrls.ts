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

const BELARUS_STATIONS: Record<string, string> = {
  "минск": "Минск-Пассажирский",
  "minsk": "Минск-Пассажирский",
  "мінск": "Минск-Пассажирский",
  "брест": "Брест-Центральный",
  "brest": "Брест-Центральный",
  "брэст": "Брест-Центральный",
  "гродно": "Гродно",
  "grodno": "Гродно",
  "гродна": "Гродно",
  "витебск": "Витебск",
  "vitebsk": "Витебск",
  "віцебск": "Витебск",
  "гомель": "Гомель-Пассажирский",
  "gomel": "Гомель-Пассажирский",
  "могилев": "Могилев-1",
  "могилёв": "Могилев-1",
  "mogilev": "Могилев-1",
  "магілёў": "Могилев-1",
  "полоцк": "Полоцк",
  "polotsk": "Полоцк",
  "пінск": "Пинск",
  "пинск": "Пинск",
  "pinsk": "Пинск",
  "лида": "Лида",
  "ліда": "Лида",
  "lida": "Лида",
  "орша": "Орша-Центральная",
  "orsha": "Орша-Центральная",
};

function normalizeCity(input: string | undefined): string {
  return input?.trim().toLowerCase().replace(/\s+/g, " ") ?? "";
}

export function isBelarusDomesticRoute(origin: string, destination: string): boolean {
  return Boolean(BELARUS_STATIONS[normalizeCity(origin)] && BELARUS_STATIONS[normalizeCity(destination)]);
}

function formatRailDate(date: string | undefined): { machine: string; display: string } {
  const source = isValidDate(date) ? new Date(`${date}T12:00:00`) : new Date(Date.now() + 14 * 86400000);
  const yyyy = source.getFullYear();
  const mm = String(source.getMonth() + 1).padStart(2, "0");
  const dd = String(source.getDate()).padStart(2, "0");
  return { machine: `${yyyy}-${mm}-${dd}`, display: `${dd}.${mm}.${yyyy}` };
}

export function generateBelarusRailUrl(params: {
  origin: string;
  destination: string;
  departDate?: string;
}): string | null {
  const from = BELARUS_STATIONS[normalizeCity(params.origin)];
  const to = BELARUS_STATIONS[normalizeCity(params.destination)];
  if (!from || !to || from === to) return null;

  const date = formatRailDate(params.departDate);
  const query = new URLSearchParams({
    from,
    to,
    date: date.machine,
    front_date: date.display,
  });
  return `https://pass.rw.by/ru/route/?${query.toString()}`;
}

export function generateBelarusBusUrl(): string {
  return "https://ticketbus.by/";
}

// ── Generators ────────────────────────────────────────────────────────────────

/**
 * Generates an Aviasales search URL.
 * Uses the path-based search format: aviasales.com/search/{ORIGIN}{DDMMYY}{DEST}
 * with passengers/trip-class as query params. The date is embedded in the path
 * (Aviasales requires it); if no departDate is given, defaults to ~14 days ahead.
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

  // Aviasales requires a date in the path (DDMMYY). Default to ~14 days ahead
  // so a search is always possible even without an explicit departDate.
  let dateStr: string;
  if (isValidDate(departDate)) {
    const d = new Date(departDate);
    const dd = String(d.getDate()).padStart(2, "0");
    const mm = String(d.getMonth() + 1).padStart(2, "0");
    const yy = String(d.getFullYear()).slice(-2);
    dateStr = `${dd}${mm}${yy}`;
  } else {
    const d = new Date();
    d.setDate(d.getDate() + 14);
    const dd = String(d.getDate()).padStart(2, "0");
    const mm = String(d.getMonth() + 1).padStart(2, "0");
    const yy = String(d.getFullYear()).slice(-2);
    dateStr = `${dd}${mm}${yy}`;
  }

  // Path segment: ORIGIN + DDMMYY + DEST (+ optional return date for round-trip)
  let pathSegment = `${originIATA}${dateStr}${destIATA}`;
  if (isValidDate(returnDate)) {
    const r = new Date(returnDate);
    const rdd = String(r.getDate()).padStart(2, "0");
    const rmm = String(r.getMonth() + 1).padStart(2, "0");
    const ryy = String(r.getFullYear()).slice(-2);
    pathSegment += `${rdd}${rmm}${ryy}`;
  }

  const p = new URLSearchParams({
    adults: String(adultCount),
    children: String(childCount),
    infants: String(infantCount),
    trip_class: "0",
  });

  return `https://www.aviasales.com/search/${pathSegment}?${p.toString()}`;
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
