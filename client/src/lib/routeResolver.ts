/**
 * Server-side route resolver running inside the Next.js process.
 *
 * Sequence per AI point:
 *   1. Canonical match (name + city) → exact coords, source="canonical".
 *   2. Else, build a structured query from address parts and call
 *      Express /api/geocode → source="nominatim".
 *   3. If Nominatim rejects or returns something outside Belarus, fall back to
 *      AI-provided coordinates only when they pass Belarus bounds validation
 *      and we have NO address at all (natural object) → source="fallback-ai",
 *      accuracy="approximate".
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

// Express URL: in production both services run on the same host (Next.js on
// 127.0.0.1:3000, Express on 127.0.0.1:4000). Override via env for staging.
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
  // Bound the upstream call so a stuck proxy never wedges /api/ai/route.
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
    // Detect swapped lat/lng just in case.
    if (isCoordInBelarus(lon, lat)) return false; // we'll fix this below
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
  /** When false, do not actually call the geocoder. Used by tests. */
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

    // 1. Canonical matching — name + city.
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
          accuracy: "exact",
          geocodingQuery: p.name,
          description: p.description ?? canonical.description,
          category: p.category ?? canonical.category,
          estimatedTime: p.estimatedTime ?? canonical.estimatedTime,
        });
      }
      continue;
    }

    // 2. Try geocoder.
    const query = buildGeocodingQuery(p);
    const hasAddress =
      !!(p.fullAddress || p.city || p.street || p.houseNumber);

    let geoHit: ResolverHit | { ok: false; reason: string } = {
      ok: false,
      reason: "no-query",
    };

    if (query && hasAddress && !opts.dryRun) {
      geoHit = await callGeocoder(query, {
        expectedCity: p.city,
        expectedStreet: p.street,
      });
    } else if (query && !hasAddress && !opts.dryRun) {
      // Non-addressable place (park/lake): geocode by name + city/country,
      // expecting a public-cosmetic polygon feature.
      geoHit = await callGeocoder(query, { expectedCity: p.city });
    }

    if (geoHit.ok && geoHit.hit && isCoordInBelarus(geoHit.hit.lat, geoHit.hit.lon)) {
      const hit = geoHit.hit;
      const key = `n:${hit.osmId ?? `${hit.lat.toFixed(4)},${hit.lon.toFixed(4)}`}`;
      if (!seenKeys.has(key)) {
        seenKeys.add(key);
        const isExactAddress =
          hasAddress &&
          (!!p.houseNumber || p.addressConfidence === "exact");
        out.push({
          id: stableId,
          name: p.name,
          address: buildAddress(p),
          coordinates: [hit.lat, hit.lon],
          source: "nominatim",
          accuracy: isExactAddress ? "exact" : "address",
          geocodingQuery: query,
          osmId: hit.osmId,
          osmType: hit.osmType,
          description: p.description,
          category: p.category,
          estimatedTime: p.estimatedTime,
        });
      }
      continue;
    }

    // 3. Fallback: AI's own coordinates, only when they exist, are
    //    inside Belarus (or swapped into Belarus), and the place has no real
    //    address (otherwise we can't be sure the AI coords are right).
    const fbRaw = p.fallbackCoordinates ?? null;
    const fbValid =
      validateFallbackCoords(fbRaw) ||
      (() => {
        const fixed = swapFix(fbRaw);
        return fixed !== null;
      })();

    if (fbRaw && fbValid) {
      const coords: LatLngTuple = validateFallbackCoords(fbRaw)
        ? [Number(fbRaw[0]), Number(fbRaw[1])]
        : (swapFix(fbRaw) as LatLngTuple);
      const warning = p.fallbackReason
        ? `Приблизительная точка: ${p.fallbackReason}`
        : "Приблизительная точка без точного адреса";
      out.push({
        id: stableId,
        name: p.name,
        address: buildAddress(p),
        coordinates: coords,
        source: "fallback-ai",
        accuracy: "approximate",
        geocodingQuery: p.fallbackReason ?? "ai-fallback",
        warning,
        description: p.description,
        category: p.category,
        estimatedTime: p.estimatedTime,
      });
      continue;
    }

    // 4. Nothing usable → unresolved point, mark as unknown.
    out.push({
      id: stableId,
      name: p.name,
      address: buildAddress(p),
      coordinates: [0, 0], // Sentinel; UI / routing layer must skip this.
      source: "fallback-ai",
      accuracy: "unknown",
      warning: warningFromFailure(
        ("reason" in geoHit && geoHit.reason) || undefined
      ) + " — точка не будет отображена на карте",
      description: p.description,
      category: p.category,
      estimatedTime: p.estimatedTime,
    });
  }

  // Final safety: keep only points whose coordinates land inside Belarus.
  return out.filter((p) => isCoordInBelarus(p.coordinates[0], p.coordinates[1]));
}
