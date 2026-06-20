import { TOP_BELARUS_ATTRACTIONS, type Attraction } from "../constants/attractions";
import type { LatLngTuple } from "./coordinates";

export interface ResolvedRoutePoint {
  name: string;
  description: string;
  coordinates: LatLngTuple;
  category: string;
  estimatedTime: string;
  estimatedCost?: number;
  placeId?: string;
  source: "known" | "ai";
  /** Back-compat alias for the older schema. */
  accuracy?: "exact" | "address" | "approximate" | "unknown";
  warning?: string;
}

function norm(s: string): string {
  return s
    .toLowerCase()
    .replace(/[«»"'.,\-–—()\[\]\/]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

// Build lookup indexes once at module load time
const BY_RU = new Map<string, Attraction>();
const BY_EN = new Map<string, Attraction>();

for (const a of TOP_BELARUS_ATTRACTIONS) {
  BY_RU.set(norm(a.name), a);
  BY_EN.set(norm(a.nameEn), a);
}

/**
 * Try to match an AI-supplied place name to a canonical attraction.
 * Returns undefined for unknown places.
 */
export function findCanonicalAttraction(aiName: string): Attraction | undefined {
  const q = norm(aiName);

  // 1. Exact match on Russian or English name
  const exact = BY_RU.get(q) ?? BY_EN.get(q);
  if (exact) return exact;

  // 2. Substring match: the normalised canonical name appears inside the AI name
  //    or the AI name appears inside the canonical name.
  //    Minimum 6 chars to avoid false positives from short words.
  for (const [k, a] of BY_RU) {
    if (k.length >= 6 && q.includes(k)) return a;
    if (q.length >= 6 && k.includes(q)) return a;
  }
  for (const [k, a] of BY_EN) {
    if (k.length >= 6 && q.includes(k)) return a;
    if (q.length >= 6 && k.includes(q)) return a;
  }

  return undefined;
}

/**
 * City-aware canonical matcher used by the resolver pipeline. When a city is
 * provided, we only return a match if the canonical place belongs to that city
 * — preventing "Мирский замок (Несвиж)" from matching the wrong canonical.
 */
export function findCanonicalAttractionSafe(
  name: string | undefined,
  city?: string
): Attraction | undefined {
  if (!name) return undefined;
  const direct = findCanonicalAttraction(name);
  if (!direct) return undefined;
  if (!city) return direct;
  const desiredCityKey = norm(city);
  const actualCityKey = norm(direct.city);
  if (!actualCityKey) return direct;
  if (desiredCityKey === actualCityKey) return direct;

  // The match is in another city — try a city-constrained lookup: pick the
  // canonical whose city matches and whose name overlaps.
  const q = norm(name);
  const candidates: Attraction[] = [];
  for (const a of TOP_BELARUS_ATTRACTIONS) {
    if (norm(a.city) !== desiredCityKey) continue;
    const ru = norm(a.name);
    const en = norm(a.nameEn);
    if (q === ru || q === en) return a;
    if (ru.includes(q) && q.length >= 6) candidates.push(a);
    else if (en.includes(q) && q.length >= 6) candidates.push(a);
    else if (q.includes(ru) && ru.length >= 6) candidates.push(a);
    else if (q.includes(en) && en.length >= 6) candidates.push(a);
  }
  return candidates[0];
}

/**
 * Resolve a list of AI-generated route points:
 * - Known places → canonical coordinates + placeId, source: "known"
 * - Unknown places → AI coordinates kept, source: "ai"
 * - Preserves AI order exactly
 * - Deduplicates by placeId (known) or normalised name (unknown)
 */
export function resolveAIRoutePoints(
  rawPoints: Array<{
    name: string;
    description?: string;
    coordinates: LatLngTuple;
    category?: string;
    estimatedTime?: string;
    estimatedCost?: number;
  }>
): ResolvedRoutePoint[] {
  const seenIds = new Set<string>();
  const seenNames = new Set<string>();
  const out: ResolvedRoutePoint[] = [];

  for (const p of rawPoints) {
    const canonical = findCanonicalAttraction(p.name);

    if (canonical) {
      if (seenIds.has(canonical.id)) continue;
      seenIds.add(canonical.id);
      out.push({
        name: p.name,
        description: p.description ?? canonical.description,
        coordinates: canonical.coordinates,
        category: p.category ?? canonical.category,
        estimatedTime: p.estimatedTime ?? canonical.estimatedTime,
        estimatedCost: p.estimatedCost,
        placeId: canonical.id,
        source: "known",
      });
    } else {
      const nameKey = norm(p.name);
      if (seenNames.has(nameKey)) continue;
      seenNames.add(nameKey);
      out.push({
        name: p.name,
        description: p.description ?? "",
        coordinates: p.coordinates,
        category: p.category ?? "other",
        estimatedTime: p.estimatedTime ?? "",
        estimatedCost: p.estimatedCost,
        source: "ai",
      });
    }
  }

  return out;
}
