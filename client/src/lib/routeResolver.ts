/**
 * Server-side route resolver running inside the Next.js process.
 *
 * Sequence per AI point:
 *   1. Try Nominatim geocoder first (most accurate for addressable places).
 *   1b. Low-quality Nominatim hit — accept with warning.
 *   2. If geocoder fails, try canonical match (name + city) as fallback.
 *   3. If no canonical, try AI-provided fallback coordinates.
 *   4. As a last resort, use Minsk center with accuracy="unknown".
 *
 * Design: Nominatim always wins over the canonical list because OSM has
 * real surveyed coordinates, while the canonical list has hand-entered
 * approximations that can be off by 1+ km.
 *
 * The list is returned in the original AI order. Duplicates are removed using
 * a canonical->name fallback key, but they NEVER cause reordering.
 */

import {
  buildGeocodingQuery,
  normKey,
  type AIRoutePlace,
  type ResolvedRouteAddress,
  type ResolvedRoutePoint,
} from "./routeSchema";
import {
  findCanonicalAttractionSafe,
} from "./canonicalPlaces";
import { isCoordInBelarus } from "./coordinates";
import type { LatLngTuple } from "./coordinates";

const RESOLVER_BASE =
  process.env.VANDROUKA_RESOLVER_URL ?? "http://127.0.0.1:4000";

// ── Express call ────────────────────────────────────────────────────────────

interface ResolverHit {
  ok: boolean;
  cached?: boolean;
  reason?: string;
  hit?: {
    lat: number;
    lon: number;
    displayName: string;
    type?: string;
    class?: string;
    osmId?: number;
    osmType?: string;
    importance?: number;
    address?: Record<string, string>;
  };
}

async function callGeocoder(
  query: string,
  ctx: { expectedCity?: string; expectedStreet?: string }
): Promise<ResolverHit> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const u = new URL("/api/geocode", RESOLVER_BASE);
    u.searchParams.set("q", query);
    if (ctx.expectedCity) u.searchParams.set("city", ctx.expectedCity);
    if (ctx.expectedStreet) u.searchParams.set("street", ctx.expectedStreet);
    const res = await fetch(u.toString(), {
      headers: { Accept: "application/json" },
      signal: controller.signal,
    });
    if (!res.ok) return { ok: false, reason: `http-${res.status}` };
    return (await res.json()) as ResolverHit;
  } catch (err) {
    console.warn("[routeResolver] geocoder call failed:", (err as Error).message);
    return { ok: false, reason: "resolver-unreachable" };
  } finally {
    clearTimeout(timer);
  }
}

// ── Helpers ────────────────────────────────────────────────────────────────

function buildAddress(p: AIRoutePlace): ResolvedRouteAddress | undefined {
  const addr: ResolvedRouteAddress = {};
  if (p.country) addr.country = p.country;
  if (p.city) addr.city = p.city;
  if (p.street) addr.street = p.street;
  if (p.houseNumber) addr.houseNumber = p.houseNumber;
  if (p.fullAddress) addr.fullAddress = p.fullAddress;
  return Object.keys(addr).length > 0 ? addr : undefined;
}

function buildStableId(p: AIRoutePlace, idx: number): string {
  if (p.id) return p.id;
  return `ai-${idx}-${normKey(p.name)}-${normKey(p.city ?? "")}`;
}

function validateFallbackCoords(v: unknown): v is LatLngTuple {
  if (!Array.isArray(v) || v.length < 2) return false;
  const lat = Number(v[0]);
  const lon = Number(v[1]);
  if (!isCoordInBelarus(lat, lon)) {
    if (isCoordInBelarus(lon, lat)) return false;
    return false;
  }
  return true;
}

function swapFix(v: unknown): LatLngTuple | null {
  if (!Array.isArray(v) || v.length < 2) return null;
  const a = Number(v[0]);
  const b = Number(v[1]);
  if (isCoordInBelarus(b, a)) return [b, a];
  return null;
}

function warningFromFailure(reason?: string): string {
  switch (reason) {
    case "no-results":
      return "Не удалось найти точку на карте";
    case "low-quality-result":
      return "Найдено слабо подходящее место — координаты приблизительные";
    case "upstream-error":
      return "Сервис геокодирования временно недоступен";
    case "resolver-unreachable":
      return "Внутренний геокодер недоступен, использованы приблизительные координаты";
    default:
      return "Точность не гарантирована";
  }
}

// ── Public pipeline ────────────────────────────────────────────────────────

export interface ResolutionOptions {
  dryRun?: boolean;
}

export async function resolveAIRoutePointsOnServer(
  aiPoints: AIRoutePlace[],
  opts: ResolutionOptions = {}
): Promise<ResolvedRoutePoint[]> {
  const out: ResolvedRoutePoint[] = [];
  const seenKeys = new Set<string>();

  for (let idx = 0; idx < aiPoints.length; idx++) {
    const p = aiPoints[idx];
    const stableId = buildStableId(p, idx);
    const query = buildGeocodingQuery(p);
    const hasAddress =
      !!(p.fullAddress || p.city || p.street || p.houseNumber);

    // 1. Try Nominatim geocoder first — always when we have a query.
    //    Nominatim uses real OSM data with surveyed coordinates, which is
    //    far more accurate than the hand-entered canonical list.
    let geoHit: ResolverHit | { ok: false; reason: string; hit?: undefined } = {
      ok: false,
      reason: "no-query",
    };

    if (query && !opts.dryRun) {
      geoHit = await callGeocoder(query, {
        expectedCity: p.city,
        expectedStreet: p.street,
      });
    }

    // 1a. High-quality Nominatim hit (passed isAcceptableHit + inside Belarus).
    if (geoHit.ok && geoHit.hit && isCoordInBelarus(geoHit.hit.lat, geoHit.hit.lon)) {
      const hit = geoHit.hit;
      const canonical = findCanonicalAttractionSafe(p.name, p.city);
      const key = `n:${hit.osmId ?? `${hit.lat.toFixed(4)},${hit.lon.toFixed(4)}`}`;
      if (!seenKeys.has(key)) {
        seenKeys.add(key);
        const isExactAddress =
          hasAddress &&
          (!!p.houseNumber || p.addressConfidence === "exact");
        out.push({
          id: stableId,
          name: p.name,
          placeId: canonical?.id,
          address: buildAddress(p),
          coordinates: [hit.lat, hit.lon],
          source: "nominatim",
          accuracy: isExactAddress ? "exact" : "address",
          geocodingQuery: query,
          osmId: hit.osmId,
          osmType: hit.osmType,
          description: p.description,
          category: p.category ?? canonical?.category,
          estimatedTime: p.estimatedTime ?? canonical?.estimatedTime,
        });
      }
      continue;
    }

    // 1b. Low-quality Nominatim hit (rejected by isAcceptableHit, but inside
    //     Belarus) — still better than canonical or AI coords.
    if (!geoHit.ok && geoHit.hit && isCoordInBelarus(geoHit.hit.lat, geoHit.hit.lon)) {
      const hit = geoHit.hit;
      const canonical = findCanonicalAttractionSafe(p.name, p.city);
      const key = `n-low:${hit.osmId ?? `${hit.lat.toFixed(4)},${hit.lon.toFixed(4)}`}`;
      if (!seenKeys.has(key)) {
        seenKeys.add(key);
        out.push({
          id: stableId,
          name: p.name,
          placeId: canonical?.id,
          address: buildAddress(p),
          coordinates: [hit.lat, hit.lon],
          source: "nominatim",
          accuracy: "address",
          geocodingQuery: query,
          osmId: hit.osmId,
          osmType: hit.osmType,
          warning: "Найдено приблизительное совпадение — координаты могут быть неточными",
          description: p.description,
          category: p.category ?? canonical?.category,
          estimatedTime: p.estimatedTime ?? canonical?.estimatedTime,
        });
      }
      continue;
    }

    // 2. Nominatim failed — fallback to canonical match (name + city).
    //    Canonical coordinates are approximate but better than nothing.
    const canonical = findCanonicalAttractionSafe(p.name, p.city);
    if (canonical) {
      const key = `c:${canonical.id}`;
      if (!seenKeys.has(key)) {
        seenKeys.add(key);
        out.push({
          id: stableId,
          name: p.name || canonical.name,
          placeId: canonical.id,
          address: buildAddress(p) ?? {
            city: canonical.city,
            country: "Беларусь",
          },
          coordinates: canonical.coordinates,
          source: "canonical",
          accuracy: "address",
          geocodingQuery: p.name,
          description: p.description ?? canonical.description,
          category: p.category ?? canonical.category,
          estimatedTime: p.estimatedTime ?? canonical.estimatedTime,
          warning: "Геокодер недоступен — использованы координаты из справочника",
        });
      }
      continue;
    }

    // 3. No Nominatim, no canonical — try AI-provided fallback coordinates.
    const fbRaw = p.fallbackCoordinates ?? null;
    let coords: LatLngTuple | null = null;
    if (fbRaw && validateFallbackCoords(fbRaw)) {
      coords = [Number(fbRaw[0]), Number(fbRaw[1])];
    } else if (fbRaw) {
      const fixed = swapFix(fbRaw);
      if (fixed) coords = fixed;
    }

    if (coords) {
      const isNonAddressable = !hasAddress || p.addressConfidence === "none";
      const warning = !isNonAddressable
        ? "Геокодер не нашёл точный адрес — координаты приблизительные"
        : p.fallbackReason
          ? `Приблизительная точка: ${p.fallbackReason}`
          : "Приблизительная точка без точного адреса";
      out.push({
        id: stableId,
        name: p.name,
        address: buildAddress(p),
        coordinates: coords,
        source: "fallback-ai",
        accuracy: isNonAddressable ? "approximate" : "address",
        geocodingQuery: p.fallbackReason ?? "ai-fallback",
        warning,
        description: p.description,
        category: p.category,
        estimatedTime: p.estimatedTime,
      });
      continue;
    }

    // 4. Nothing usable — place near city center or Minsk center.
    const fallbackCoords: LatLngTuple =
      (fbRaw && (() => {
        if (validateFallbackCoords(fbRaw)) return [Number(fbRaw[0]), Number(fbRaw[1])] as LatLngTuple;
        const f = swapFix(fbRaw);
        return f;
      })()) ?? [53.9023, 27.5619] as LatLngTuple;
    out.push({
      id: stableId,
      name: p.name,
      address: buildAddress(p),
      coordinates: fallbackCoords,
      source: "fallback-ai",
      accuracy: "unknown",
      warning: warningFromFailure(
        ("reason" in geoHit && geoHit.reason) || undefined
      ) + " — координаты приблизительные",
      description: p.description,
      category: p.category,
      estimatedTime: p.estimatedTime,
    });
  }

  return out;
}
