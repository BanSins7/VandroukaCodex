/**
 * Server-side Nominatim proxy with in-memory cache + throttle.
 *
 * Responsibilities:
 *   - One outbound fetch path with a correct User-Agent (Nominatim ToS).
 *   - In-memory LRU cache keyed by normalised query string.
 *   - Token-bucket throttle so we never hammer Nominatim (max 1 req / 1100 ms).
 *   - Hard rate-limit (HTTP 429) on excessive upstream failures.
 *
 * Notes:
 *   - We do NOT expose raw Nominatim errors to clients. Errors are logged and
 *     turned into structured { ok: false } responses.
 *   - The result is normalised (lat/lon parsed to numbers) and bounds-checked
 *     against Belarus before it leaves this module.
 */

import { isCoordInBelarus } from "./geo";

export interface GeocodeHit {
  lat: number;
  lon: number;
  displayName: string;
  type?: string;
  class?: string;
  osmId?: number;
  osmType?: string;
  /** Confidence score from Nominatim importance (0..1). */
  importance?: number;
  /** Raw address parts — useful for quality checks. */
  address?: Record<string, string>;
}

export interface GeocodeResult {
  ok: boolean;
  hit?: GeocodeHit;
  reason?: string;
  cached?: boolean;
}

type CacheEntry = { result: GeocodeResult; expiresAt: number };
type CacheValue = GeocodeHit;

const NOMINATIM_BASE =
  process.env.NOMINATIM_BASE ?? "https://nominatim.openstreetmap.org";
const USER_AGENT =
  process.env.NOMINATIM_USER_AGENT ?? "Vandrouka/1.0 (contact@vandrouka.by)";

// ── Cache ────────────────────────────────────────────────────────────────────

const CACHE_TTL_MS = Number(process.env.GEOCODER_CACHE_TTL_MS ?? 24 * 60 * 60 * 1000);
const CACHE_MAX = Number(process.env.GEOCODER_CACHE_MAX ?? 5000);
const cache = new Map<string, CacheValue>();
const pending = new Map<string, Promise<GeocodeResult>>();

function cacheGet(key: string): CacheValue | undefined {
  const v = cache.get(key);
  if (!v) return undefined;
  return v;
}

function cacheSet(key: string, value: CacheValue): void {
  if (cache.size >= CACHE_MAX) {
    // LRU-ish: drop the oldest insertion.
    const oldest = cache.keys().next().value;
    if (oldest !== undefined) cache.delete(oldest);
  }
  cache.set(key, value);
}

export function geocodeCacheSize(): number {
  return cache.size;
}

export function geocodeCacheClear(): void {
  cache.clear();
}

// ── Throttle (single-flight + 1 req ≤ 1100ms — Nominatim absolute max) ──────

const MIN_INTERVAL_MS = Number(process.env.GEOCODER_MIN_INTERVAL_MS ?? 1100);
let lastRequestAt = 0;
let queueTail: Promise<void> = Promise.resolve();

async function takeSlot(): Promise<void> {
  // Chain onto the queue tail so back-to-back calls happen sequentially at
  // minimum MIN_INTERVAL_MS apart. Simple, conservative, correct.
  const wait = (ms: number) =>
    new Promise<void>((resolve) => setTimeout(resolve, ms));
  const run = queueTail.then(async () => {
    const now = Date.now();
    const elapsed = now - lastRequestAt;
    if (elapsed < MIN_INTERVAL_MS) await wait(MIN_INTERVAL_MS - elapsed);
    lastRequestAt = Date.now();
  });
  queueTail = run.catch(() => undefined);
  return run;
}

// ── Query normalisation ──────────────────────────────────────────────────────

export function buildNominatimQuery(input: string | string[]): string {
  return (Array.isArray(input) ? input.join(", ") : input)
    .trim()
    .replace(/\s+/g, " ")
    .replace(/ё/gi, (m) => m); // Keep ё as-is, but normalise casing later.
}

function cacheKey(query: string, opts: { cityBias?: string }): string {
  return `${normKey(query)}|${normKey(opts.cityBias ?? "")}`;
}

function normKey(s: string): string {
  return s
    .toLowerCase()
    .replace(/[«»"'.,\-–—()\[\]\/]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

// ── Validation ───────────────────────────────────────────────────────────────

/**
 * Decide whether a Nominatim hit is good enough to be the actual destination
 * rather than, say, a country-level or region-level match when the request
 * asked for a city/street/building.
 */
export function isAcceptableHit(
  hit: GeocodeHit,
  ctx: { expectedCity?: string; expectedStreet?: string; hasHouseNumber?: boolean }
): boolean {
  if (!isCoordInBelarus(hit.lat, hit.lon)) return false;

  // For house numbers we want a real building / amenity / house, not a suburb.
  if (ctx.hasHouseNumber) {
    const cls = hit.class ?? "";
    const type = hit.type ?? "";
    const buildingLike =
      cls === "building" ||
      cls === "amenity" ||
      cls === "shop" ||
      cls === "tourism" ||
      cls === "historic" ||
      cls === "leisure" ||
      cls === "office" ||
      type === "house" ||
      type === "building" ||
      type === "apartments" ||
      type === "residential";
    if (!buildingLike) return false;
  }

  // If we asked for a specific city, the result should mention it (loose).
  if (ctx.expectedCity) {
    const haystack = (hit.displayName ?? "").toLowerCase();
    const city = normKey(ctx.expectedCity);
    if (city && !haystack.includes(city)) return false;
  }

  // If we asked for a specific street, the display name should contain it.
  if (ctx.expectedStreet) {
    const haystack = (hit.displayName ?? "").toLowerCase();
    const street = normKey(ctx.expectedStreet);
    const streetWords = street.split(/\s+/).filter(w => w.length > 1);
    const prefixes = new Set(["улица","ул","проспект","пр","площадь","пл","бульвар","бул","переулок","пер","пр-т","пр-д"]);
    const coreWords = streetWords.filter(w => !prefixes.has(w));
    const core = coreWords.join(" ");
    if (core.length >= 3 && !haystack.includes(core)) return false;
  }

  return true;
}

// ── Core fetch ───────────────────────────────────────────────────────────────

interface NominatimRawResult {
  lat: string;
  lon: string;
  display_name: string;
  type?: string;
  class?: string;
  importance?: number;
  osm_id?: number;
  osm_type?: string;
  address?: Record<string, string>;
}

async function fetchOnce(query: string): Promise<NominatimRawResult[]> {
  const url =
    `${NOMINATIM_BASE}/search?` +
    new URLSearchParams({
      q: query,
      format: "json",
      addressdetails: "1",
      namedetails: "0",
      limit: "5",
      countrycodes: "by",
    }).toString();

  await takeSlot();

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 10_000);
  try {
    const res = await fetch(url, {
      headers: {
        "User-Agent": USER_AGENT,
        Accept: "application/json",
        "Accept-Language": "ru,be,en;q=0.8",
      },
      signal: controller.signal,
    });
    if (res.status === 429) {
      throw new Error("Nominatim returned 429 (rate limit)");
    }
    if (!res.ok) throw new Error(`Nominatim HTTP ${res.status}`);
    return (await res.json()) as NominatimRawResult[];
  } finally {
    clearTimeout(timeout);
  }
}

function toHit(raw: NominatimRawResult): GeocodeHit {
  return {
    lat: Number(raw.lat),
    lon: Number(raw.lon),
    displayName: raw.display_name,
    type: raw.type,
    class: raw.class,
    osmId: raw.osm_id,
    osmType: raw.osm_type,
    importance: raw.importance,
    address: raw.address,
  };
}

// ── Public API ───────────────────────────────────────────────────────────────

export interface GeocodeOptions {
  /** When provided, results that don't pass `isAcceptableHit` against the city
   *  are rejected. Use for address-level queries. */
  expectedCity?: string;
  expectedStreet?: string;
  hasHouseNumber?: boolean;
}

/**
 * Forward-geocode a place name / address.
 *
 * Returns at most one sanitised hit. Cached. Throttled.
 */
export async function geocodeSearch(
  query: string,
  opts: GeocodeOptions = {}
): Promise<GeocodeResult> {
  if (!query || !query.trim()) {
    return { ok: false, reason: "empty-query" };
  }

  const key = cacheKey(query, { cityBias: opts.expectedCity });

  const cached = cacheGet(key);
  if (cached) {
    const ok = isAcceptableHit(cached, opts);
    return {
      ok,
      hit: cached,
      reason: ok ? undefined : "cached-hit-rejected",
      cached: true,
    };
  }

  // Single-flight — concurrent callers resolve to the same fetch.
  const existing = pending.get(key);
  if (existing) return existing;

  const promise = (async (): Promise<GeocodeResult> => {
    try {
      const raws = await fetchOnce(query);
      if (raws.length === 0) {
        const empty: GeocodeResult = { ok: false, reason: "no-results" };
        return empty;
      }
      // Prefer the highest-importance hit that passes our quality filter.
      const ranked = raws
        .map((r) => toHit(r))
        .sort((a, b) => (b.importance ?? 0) - (a.importance ?? 0));
      const accepted = ranked.find((h) => isAcceptableHit(h, opts));
      const chosen = accepted ?? ranked[0];

      // Cache even the low-quality pick — better to remember "we tried" than
      // re-hit Nominatim on every render — but tag it as not-ok.
      cacheSet(key, chosen);

      if (accepted && isCoordInBelarus(accepted.lat, accepted.lon)) {
        return { ok: true, hit: accepted };
      }
      return {
        ok: false,
        reason: "low-quality-result",
        hit: isCoordInBelarus(chosen.lat, chosen.lon) ? chosen : undefined,
      };
    } catch (err) {
      console.warn("[geocoder] search failed:", (err as Error).message);
      return { ok: false, reason: "upstream-error" };
    } finally {
      pending.delete(key);
    }
  })();

  pending.set(key, promise);
  return promise;
}

/**
 * Reverse-geocode: lat/lon → display_name + address parts.
 * Used by ChatScreen for the "first open" geolocation banner.
 */
export async function geocodeReverse(
  lat: number,
  lon: number
): Promise<GeocodeResult> {
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) {
    return { ok: false, reason: "bad-coords" };
  }
  if (!isCoordInBelarus(lat, lon)) {
    return { ok: false, reason: "outside-belarus" };
  }

  const key = `rev:${lat.toFixed(4)},${lon.toFixed(4)}`;
  const cached = cacheGet(key);
  if (cached) {
    return { ok: true, hit: cached, cached: true };
  }

  const existing = pending.get(key);
  if (existing) return existing;

  const promise = (async (): Promise<GeocodeResult> => {
    try {
      const url =
        `${NOMINATIM_BASE}/reverse?` +
        new URLSearchParams({
          lat: String(lat),
          lon: String(lon),
          format: "json",
          addressdetails: "1",
          zoom: "10",
        }).toString();

      await takeSlot();

      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 10_000);
      try {
        const res = await fetch(url, {
          headers: {
            "User-Agent": USER_AGENT,
            Accept: "application/json",
            "Accept-Language": "ru,be,en;q=0.8",
          },
          signal: controller.signal,
        });
        if (!res.ok) throw new Error(`Nominatim HTTP ${res.status}`);
        const raw = (await res.json()) as NominatimRawResult & {
          error?: string;
        };
        if (raw.error) return { ok: false, reason: "no-results" };
        const hit = toHit(raw);
        cacheSet(key, hit);
        return { ok: true, hit };
      } finally {
        clearTimeout(timeout);
      }
    } catch (err) {
      console.warn("[geocoder] reverse failed:", (err as Error).message);
      return { ok: false, reason: "upstream-error" };
    } finally {
      pending.delete(key);
    }
  })();

  pending.set(key, promise);
  return promise;
}
