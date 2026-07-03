/**
 * Transport node resolver.
 *
 * Maps an arbitrary route point (attraction / POI / external origin / stop) to a
 * transport node a schedule search can be reasoned about:
 *
 *   - a human-readable display name (for UI)
 *   - the city it belongs to (for same-city detection)
 *   - optional coordinates / country
 *   - a Yandex Rasp code hint (city/station slug) when known
 *   - a confidence level ("exact" | "city" | "nearest" | "fallback" | "unknown")
 *
 * Strict rules (root-cause fix):
 *   - Attraction titles are NEVER valid station/city codes. "National Art Museum
 *     of the Republic of Belarus" is an attraction → must resolve to "Minsk".
 *   - point.city wins first when provided (catalog ships it).
 *   - point.coordinates only feed the nearest-known-city heuristic.
 *   - This resolver is synchronous + in-memory cached: no geocoding per render.
 *
 * The real station/city code lookup against the Yandex Rasp stations_list runs
 * server-side in `client/src/server/yandexTransport` and is invoked by the
 * `/api/transport/yandex/route` route handler. The frontend only needs the city
 * tier to decide same-city/intercity/help and to pass a stable display label.
 */

import type { CatalogLocation } from "@/types/tripLocationsCatalog";
import type { DepartureLocation } from "@/onboarding/onboardingTypes";

export type TransportNodeType = "city" | "station" | "poi" | "unknown";

export type TransportNodeConfidence =
  | "exact"
  | "city"
  | "nearest"
  | "fallback"
  | "unknown";

export interface TransportNodeCoordinates {
  lat: number;
  lng: number;
}

export interface TransportNode {
  displayName: string;
  city?: string;
  country?: string;
  coordinates?: TransportNodeCoordinates;
  /** City/station slug usable by Yandex Rasp public route pages, when known. */
  yandexCode?: string;
  nodeType: TransportNodeType;
  confidence: TransportNodeConfidence;
  warning?: string;
}

export interface TransportPointInput {
  /** Free-form label used by the UI (attraction title, departure city, ...). */
  label?: string;
  /** Canonical city, when known (catalog stores this). */
  city?: string;
  country?: string;
  coordinates?: TransportNodeCoordinates;
}

// ── Static city alias table ───────────────────────────────────────────────────
// Keys: lowercase normalized (ё→е, no punctuation). Values: canonical EN label.
// Mirrors the subset of Belarus + nearby hubs supported by the project.

const CITY_ALIASES: Record<string, string> = {
  // Belarus
  "минск": "Minsk", "мінск": "Minsk", minsk: "Minsk",
  "брест": "Brest", "брэст": "Brest", brest: "Brest",
  "гродно": "Grodno", "гродна": "Grodno", grodno: "Grodno", hrodna: "Grodno",
  "витебск": "Vitebsk", "віцебск": "Vitebsk", vitebsk: "Vitebsk",
  "гомель": "Gomel", gomel: "Gomel", homel: "Gomel",
  "могилев": "Mogilev", "могилёв": "Mogilev", "магілёў": "Mogilev",
  mogilev: "Mogilev", mahilyow: "Mogilev",
  "мир": "Mir", mir: "Mir",
  "несвиж": "Nesvizh", "нясвіж": "Nesvizh", nesvizh: "Nesvizh",
  "барановичи": "Baranovichi", baranovichi: "Baranovichi",
  "орша": "Orsha", orsha: "Orsha",
  "молодечно": "Molodechno", molodechno: "Molodechno",
  "заславль": "Zaslavl", zaslavl: "Zaslavl",
  "слуцк": "Slutsk", slutsk: "Slutsk",
  "солигорск": "Salihorsk", salihorsk: "Salihorsk", soligorsk: "Salihorsk",
  // Russia / neighbours
  "москва": "Moscow", moscow: "Moscow",
  "санкт-петербург": "Saint Petersburg", "петербург": "Saint Petersburg",
  "calicut": "Saint Petersburg", "saint petersburg": "Saint Petersburg",
  "калининград": "Kaliningrad", kaliningrad: "Kaliningrad",
  "смоленск": "Smolensk", smolensk: "Smolensk",
  // Europe
  "варшава": "Warsaw", warsaw: "Warsaw",
  "вильнюс": "Vilnius", vilnius: "Vilnius",
  "рига": "Riga", riga: "Riga",
  "киев": "Kyiv", "київ": "Kyiv", kyiv: "Kyiv", kiev: "Kyiv",
};

/**
 * Known attraction → city mappings for famous Belarus POIs that appear in
 * onboarding route stops. Keeps the resolver from ever returning an attraction
 * title as a station. New catalog places should additionally ship `city` in
 * their metadata; this table only covers the demo + headline destinations.
 */
const ATTRACTION_TO_CITY: Record<string, string> = {
  // Minsk POIs
  "national art museum of the republic of belarus": "Minsk",
  "national art museum": "Minsk",
  "belarusian state museum of the great patriotic war": "Minsk",
  "great patriotic war museum": "Minsk",
  "museum of the great patriotic war": "Minsk",
  "mtz industrial tour": "Minsk",
  "mostovshchikov industrial tour": "Minsk",
  "belarusian state circus": "Minsk",
  "victory square minsk": "Minsk",
  "independence square minsk": "Minsk",
  "upper town minsk": "Minsk",
  // Brest region POIs
  "brest fortress": "Brest",
  "брестская крепость": "Brest",
  // Belovezhskaya Pushcha lives ~70km from Brest in Kamenyuki — NOT a Brest
  // city POI. Leave it out of the city table so it falls through to the
  // "help" / "no fake train link" path per the resolver rules.
  // Mir / Nesvizh
  "mir castle": "Mir",
  "мирский замок": "Mir",
  "mirskі zamek": "Mir",
  "nesvizh palace": "Nesvizh",
  "несвижский дворец": "Nesvizh",
  "nesvizh castle": "Nesvizh",
};

const CITY_TO_YANDEX_SLUG: Record<string, string> = {
  Minsk: "minsk",
  Brest: "brest",
  Grodno: "grodno",
  Vitebsk: "vitebsk",
  Gomel: "gomel",
  Mogilev: "mogilev",
  Mir: "mir",
  Nesvizh: "nesvizh",
  Baranovichi: "baranovichi",
  Orsha: "orsha",
  Molodechno: "molodechno",
  Zaslavl: "zaslavl",
  Slutsk: "slutsk",
  Salihorsk: "salihorsk",
  Moscow: "moscow",
  "Saint Petersburg": "saint-petersburg",
  Kaliningrad: "kaliningrad",
  Smolensk: "smolensk",
  Warsaw: "warsaw",
  Vilnius: "vilnius",
  Riga: "riga",
  Kyiv: "kiev",
};

// Belarus major city coordinates for the nearest-city heuristic.
const CITY_CENTROIDS: Array<{ city: string; lat: number; lng: number }> = [
  { city: "Minsk", lat: 53.9006, lng: 27.559 },
  { city: "Brest", lat: 52.0975, lng: 23.7341 },
  { city: "Grodno", lat: 53.6694, lng: 23.8258 },
  { city: "Vitebsk", lat: 55.1904, lng: 30.2049 },
  { city: "Gomel", lat: 52.4345, lng: 30.9754 },
  { city: "Mogilev", lat: 53.9007, lng: 30.3326 },
  { city: "Mir", lat: 53.4517, lng: 26.4677 },
  { city: "Nesvizh", lat: 53.2186, lng: 26.6744 },
];

const COUNTRY_HINTS: Array<{ match: RegExp; country: string }> = [
  { match: /belarus|беларус|белорусс/i, country: "Belarus" },
  { match: /russia|россия|рф\b/i, country: "Russia" },
  { match: /poland|польша/i, country: "Poland" },
  { match: /lithuania|литва/i, country: "Lithuania" },
  { match: /latvia|латвия/i, country: "Latvia" },
];

// ── Normalizers ───────────────────────────────────────────────────────────────

function normalizeLookup(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/ё/g, "е")
    .replace(/[(),]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function pickFirstNonEmpty(...values: Array<string | undefined | null>): string | undefined {
  for (const value of values) {
    const trimmed = value?.trim();
    if (trimmed) return trimmed;
  }
  return undefined;
}

function cityFromAlias(input: string): string | undefined {
  const normalized = normalizeLookup(input);
  if (!normalized) return undefined;
  if (CITY_ALIASES[normalized]) return CITY_ALIASES[normalized];

  const firstWord = normalized.split(/[\s,]/)[0] ?? "";
  if (CITY_ALIASES[firstWord]) return CITY_ALIASES[firstWord];

  for (const [alias, canonical] of Object.entries(CITY_ALIASES)) {
    if (alias.length >= 4 && (normalized.includes(alias) || alias.includes(normalized))) {
      return canonical;
    }
  }
  return undefined;
}

function cityFromAttraction(label: string): string | undefined {
  const normalized = normalizeLookup(label);
  if (!normalized) return undefined;
  if (ATTRACTION_TO_CITY[normalized]) return ATTRACTION_TO_CITY[normalized];
  for (const [needle, city] of Object.entries(ATTRACTION_TO_CITY)) {
    if (needle.length >= 6 && normalized.includes(needle)) return city;
  }
  return undefined;
}

function countryFromText(value: string): string | undefined {
  const text = normalizeLookup(value);
  for (const hint of COUNTRY_HINTS) {
    if (hint.match.test(text)) return hint.country;
  }
  return undefined;
}

function nearestCityByCoordinates(
  coords?: TransportNodeCoordinates,
): { city?: string; distanceKm: number } {
  if (!coords) return { distanceKm: Number.POSITIVE_INFINITY };
  for (const centroid of CITY_CENTROIDS) {
    const dx = centroid.lat - coords.lat;
    const dy = centroid.lng - coords.lng;
    const approxKm = Math.sqrt(dx * dx + dy * dy) * 111;
    if (approxKm < 8) {
      return { city: centroid.city, distanceKm: approxKm };
    }
  }
  return { distanceKm: Number.POSITIVE_INFINITY };
}

// ── Cache (process-wide for the client runtime; tiny, key = label) ────────────

const nodeCache = new Map<string, TransportNode>();

/**
 * Resolve a route point to a transport node.
 *
 * Inputs accepted (order of preference):
 *   1. CatalogLocation  ─ attraction/POI with city + coordinates
 *   2. DepartureLocation ─ onboarding origin
 *   3. plain object      ─ { label, city, country, coordinates }
 *   4. string            ─ raw city/attraction label
 *
 * Rules:
 *   - prefers point.city when provided
 *   - attraction titles resolve to their host city (never used as station)
 *   - coordinates fall back to the nearest known city within ~8km
 *   - yandexCode is the public slug from CITY_TO_YANDEX_SLUG, not a station code
 *
 * No network calls happen here.
 */
export function resolveTransportNode(
  point: CatalogLocation | DepartureLocation | TransportPointInput | string | null | undefined,
): TransportNode {
  if (point == null) return unknownNode();

  if (typeof point === "string") {
    return memoize(point, "", () => resolveFromInput({ label: point }));
  }

  const label =
    (isCatalog(point) && displayNameOrName(point)) ||
    (isDeparture(point) && point.label) ||
    (point as TransportPointInput).label ||
    (isCatalog(point) && point.name) ||
    "";
  const city = (point as TransportPointInput).city;
  const country = (point as TransportPointInput).country;
  const coordinates = (point as TransportPointInput).coordinates;

  // Cache key MUST include the input city/country/coordinates, not just the
  // label: a prior call with { label: "Foo", city: "Minsk" } and a later call
  // with the bare string "Foo" are NOT the same — the latter must fall through
  // to the attraction/coordinate heuristics and must NOT inherit the
  // explicit city of the earlier structured input. Without city in the key,
  // one call polluted the cache for every later call reusing the same label
  // (root-cause of the broken "Trostents=Minsk" behavior).
  const coordsKey =
    coordinates && typeof coordinates.lat === "number" && typeof coordinates.lng === "number"
      ? `${coordinates.lat.toFixed(4)},${coordinates.lng.toFixed(4)}`
      : "";
  return memoize(
    label || city || "",
    [city ?? "", country ?? "", coordsKey].join("|"),
    () => resolveFromInput({ label, city, country, coordinates }),
  );
}

function memoize(key: string, subKey: string, factory: () => TransportNode): TransportNode {
  const cacheKey = `${normalizeLookup(key)}#${normalizeLookup(subKey)}` || "__empty__";
  const existing = nodeCache.get(cacheKey);
  if (existing) return existing;
  const next = factory();
  nodeCache.set(cacheKey, next);
  return next;
}

function resolveFromInput(input: TransportPointInput): TransportNode {
  const label = input.label?.trim() ?? "";
  const city = input.city?.trim();
  const country = input.country?.trim();
  const coords = input.coordinates;

  // 1. explicit city wins
  if (city) {
    const canonical = cityFromAlias(city) ?? city;
    return {
      displayName: label || canonical,
      city: canonical,
      country: country ?? countryFromText(city) ?? countryFromText(label),
      coordinates: coords,
      yandexCode: CITY_TO_YANDEX_SLUG[canonical] ?? CITY_TO_YANDEX_SLUG[city],
      nodeType: "city",
      confidence: "city",
    };
  }

  // 2. label is a city itself
  const labelCity = label ? cityFromAlias(label) : undefined;
  if (labelCity) {
    return {
      displayName: label || labelCity,
      city: labelCity,
      country: countryFromText(label),
      coordinates: coords,
      yandexCode: CITY_TO_YANDEX_SLUG[labelCity],
      nodeType: "city",
      confidence: "city",
    };
  }

  // 3. label is a known attraction → host city
  const attractionCity = label ? cityFromAttraction(label) : undefined;
  if (attractionCity) {
    return {
      displayName: label || attractionCity,
      city: attractionCity,
      country: country ?? countryFromText(label),
      coordinates: coords,
      yandexCode: CITY_TO_YANDEX_SLUG[attractionCity],
      nodeType: "poi",
      confidence: "city",
      warning: "attraction-resolved-to-city",
    };
  }

  // 4. coordinates match a known city centroid
  const nearest = nearestCityByCoordinates(coords);
  if (nearest.city) {
    return {
      displayName: label || nearest.city,
      city: nearest.city,
      country,
      coordinates: coords,
      yandexCode: CITY_TO_YANDEX_SLUG[nearest.city],
      nodeType: "city",
      confidence: "nearest",
      warning: "nearest-city-from-coordinates",
    };
  }

  // 5. fallback — keep the raw label touched up, no city/code claim
  if (label) {
    return {
      displayName: label,
      country,
      coordinates: coords,
      nodeType: "unknown",
      confidence: "fallback",
      warning: "no-city-resolved",
    };
  }

  return unknownNode();
}

function unknownNode(): TransportNode {
  return {
    displayName: "",
    nodeType: "unknown",
    confidence: "unknown",
    warning: "empty-input",
  };
}

function displayNameOrName(catalog: CatalogLocation | TransportPointInput): string | undefined {
  if (isCatalog(catalog)) {
    return (
      catalog.displayName ??
      catalog.nameEn ??
      catalog.nameRu ??
      catalog.name ??
      undefined
    );
  }
  return undefined;
}

function isCatalog(point: unknown): point is CatalogLocation {
  return (
    typeof point === "object" &&
    point !== null &&
    "nameKey" in (point as Record<string, unknown>) &&
    "category" in (point as Record<string, unknown>)
  );
}

function isDeparture(point: unknown): point is DepartureLocation {
  return (
    typeof point === "object" &&
    point !== null &&
    "source" in (point as Record<string, unknown>) &&
    typeof (point as DepartureLocation).source !== "undefined"
  );
}

// ── Same-city detection ───────────────────────────────────────────────────────

/**
 * Returns true when `from` and `to` resolve to the same city. When both points
 * resolve to an unknown city, this returns false (intercity / fall-back path)
 * so the frontend can still attempt the server-side schedule fetch.
 */
export function isSameCity(
  from: TransportNode | TransportPointInput | string | null | undefined,
  to: TransportNode | TransportPointInput | string | null | undefined,
): boolean {
  const a = isTransportNode(from) ? from : resolveTransportNode(from as TransportPointInput | string);
  const b = isTransportNode(to) ? to : resolveTransportNode(to as TransportPointInput | string);
  if (!a.city || !b.city) return false;
  return a.city.toLowerCase() === b.city.toLowerCase();
}

function isTransportNode(value: unknown): value is TransportNode {
  return (
    typeof value === "object" &&
    value !== null &&
    "nodeType" in (value as Record<string, unknown>) &&
    "confidence" in (value as Record<string, unknown>)
  );
}

/** Pick the best friend-facing display names for `from` and `to`. */
export function selectTransportDisplayNames(
  fromNode: TransportNode,
  toNode: TransportNode,
): { from: string; to: string } {
  return {
    from: fromNode.city ?? fromNode.displayName,
    to: toNode.city ?? toNode.displayName,
  };
}

export { pickFirstNonEmpty };
