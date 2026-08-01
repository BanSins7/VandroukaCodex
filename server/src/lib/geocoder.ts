/**
 * Nominatim proxy with cache + throttle (from deploy branch).
 */

import { isCoordInBelarus } from "./geo.js";

export interface GeocodeHit {
  lat: number;
  lon: number;
  displayName: string;
  type?: string;
  class?: string;
  osmId?: number;
  osmType?: string;
  importance?: number;
  address?: Record<string, string>;
}

export interface GeocodeResult {
  ok: boolean;
  hit?: GeocodeHit;
  reason?: string;
  cached?: boolean;
}

type CacheValue = GeocodeHit;

const NOMINATIM_BASE =
  process.env.NOMINATIM_BASE ?? "https://nominatim.openstreetmap.org";
const USER_AGENT =
  process.env.NOMINATIM_USER_AGENT ?? "Vandrouka/1.0 (contact@vandrouka.by)";

const CACHE_MAX = Number(process.env.GEOCODER_CACHE_MAX ?? 5000);
const cache = new Map<string, CacheValue>();
const pending = new Map<string, Promise<GeocodeResult>>();

function cacheGet(key: string): CacheValue | undefined {
  return cache.get(key);
}

function cacheSet(key: string, value: CacheValue): void {
  if (cache.size >= CACHE_MAX) {
    const oldest = cache.keys().next().value;
    if (oldest !== undefined) cache.delete(oldest);
  }
  cache.set(key, value);
}

const MIN_INTERVAL_MS = Number(process.env.GEOCODER_MIN_INTERVAL_MS ?? 1100);
let lastRequestAt = 0;
let queueTail: Promise<void> = Promise.resolve();

async function takeSlot(): Promise<void> {
  const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
  const run = queueTail.then(async () => {
    const now = Date.now();
    const elapsed = now - lastRequestAt;
    if (elapsed < MIN_INTERVAL_MS) await wait(MIN_INTERVAL_MS - elapsed);
    lastRequestAt = Date.now();
  });
  queueTail = run.catch(() => undefined);
  return run;
}

function cacheKey(query: string, opts: { cityBias?: string; allowOutsideBelarus?: boolean }): string {
  return `${normKey(query)}|${normKey(opts.cityBias ?? "")}|${opts.allowOutsideBelarus ? "world" : "by"}`;
}

function normKey(s: string): string {
  return s
    .toLowerCase()
    .replace(/[«»"'.,\-–—()\[\]\/]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function isAcceptableHit(
  hit: GeocodeHit,
  ctx: {
    expectedCity?: string;
    expectedStreet?: string;
    hasHouseNumber?: boolean;
    allowOutsideBelarus?: boolean;
  }
): boolean {
  if (!ctx.allowOutsideBelarus && !isCoordInBelarus(hit.lat, hit.lon)) return false;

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

  if (ctx.expectedCity) {
    const haystack = (hit.displayName ?? "").toLowerCase();
    const city = normKey(ctx.expectedCity);
    if (city && !haystack.includes(city)) return false;
  }

  if (ctx.expectedStreet) {
    const haystack = (hit.displayName ?? "").toLowerCase();
    const street = normKey(ctx.expectedStreet);
    const streetWords = street.split(/\s+/).filter((w) => w.length > 1);
    const prefixes = new Set([
      "улица", "ул", "проспект", "пр", "площадь", "пл", "бульвар", "бул",
      "переулок", "пер", "пр-т", "пр-д",
    ]);
    const coreWords = streetWords.filter((w) => !prefixes.has(w));
    const core = coreWords.join(" ");
    if (core.length >= 3 && !haystack.includes(core)) return false;
  }

  return true;
}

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

async function fetchOnce(query: string, allowOutsideBelarus = false): Promise<NominatimRawResult[]> {
  const params = new URLSearchParams({
    q: query,
    format: "json",
    addressdetails: "1",
    namedetails: "0",
    limit: "5",
  });
  if (!allowOutsideBelarus) params.set("countrycodes", "by");
  const url =
    `${NOMINATIM_BASE}/search?` +
    params.toString();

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
    if (res.status === 429) throw new Error("Nominatim returned 429 (rate limit)");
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

export interface GeocodeOptions {
  expectedCity?: string;
  expectedStreet?: string;
  hasHouseNumber?: boolean;
  /** Reserved for verified departure/return/transit points, never tourist POIs. */
  allowOutsideBelarus?: boolean;
}

export async function geocodeSearch(
  query: string,
  opts: GeocodeOptions = {}
): Promise<GeocodeResult> {
  if (!query || !query.trim()) return { ok: false, reason: "empty-query" };

  const key = cacheKey(query, {
    cityBias: opts.expectedCity,
    allowOutsideBelarus: opts.allowOutsideBelarus,
  });
  const cached = cacheGet(key);
  if (cached) {
    const ok = isAcceptableHit(cached, opts);
    return { ok, hit: cached, reason: ok ? undefined : "cached-hit-rejected", cached: true };
  }

  const existing = pending.get(key);
  if (existing) return existing;

  const promise = (async (): Promise<GeocodeResult> => {
    try {
      const raws = await fetchOnce(query, opts.allowOutsideBelarus);
      if (raws.length === 0) return { ok: false, reason: "no-results" };

      const ranked = raws
        .map((r) => toHit(r))
        .sort((a, b) => (b.importance ?? 0) - (a.importance ?? 0));
      const accepted = ranked.find((h) => isAcceptableHit(h, opts));
      const chosen = accepted ?? ranked[0];
      cacheSet(key, chosen);

      if (accepted && (opts.allowOutsideBelarus || isCoordInBelarus(accepted.lat, accepted.lon))) {
        return { ok: true, hit: accepted };
      }
      return {
        ok: false,
        reason: "low-quality-result",
        hit: opts.allowOutsideBelarus || isCoordInBelarus(chosen.lat, chosen.lon) ? chosen : undefined,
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

export async function geocodeReverse(lat: number, lon: number): Promise<GeocodeResult> {
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return { ok: false, reason: "bad-coords" };
  if (!isCoordInBelarus(lat, lon)) return { ok: false, reason: "outside-belarus" };

  const key = `rev:${lat.toFixed(4)},${lon.toFixed(4)}`;
  const cached = cacheGet(key);
  if (cached) return { ok: true, hit: cached, cached: true };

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
        const raw = (await res.json()) as NominatimRawResult & { error?: string };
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
