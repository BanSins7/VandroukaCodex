/**
 * Route schema shared between client (Next.js) and server (Express).
 *
 * The pipeline:
 *   1. AI returns structured address data (no coordinates as primary source).
 *   2. Server resolver matches canonical places, geocodes the rest via Nominatim,
 *      validates OSM results, and only then assigns coordinates.
 *   3. ResolvedRoutePoint is what the map / routing / chat see.
 *
 * Order is preserved by array index everywhere — there is NO orderIndex field on
 * a persisted point. The map, chat, planner, export, and routing all read the
 * array in order.
 */

import type { LatLngTuple } from "./coordinates";

// ── AI → resolver handoff ────────────────────────────────────────────────────

/**
 * What the AI returns. Coordinates are NOT trusted — they are only used as a
 * last-resort fallback for non-addressable natural features when the resolver
 * cannot reach Nominatim.
 */
export interface AIRoutePlace {
  /** Stable client-side id so React keys survive re-renders. */
  id?: string;
  /** Display name in the user's language. */
  name: string;
  /** Optional context for matching & geocoding. All optional but encouraged. */
  city?: string;
  street?: string;
  houseNumber?: string;
  country?: string;
  /** A pre-built single-line address, if the AI can compose it confidently. */
  fullAddress?: string;
  type?:
    | "attraction"
    | "museum"
    | "hotel"
    | "restaurant"
    | "nature"
    | "transport"
    | "other";
  /**
   * How confident the AI is in the address.
   * - "exact"   — known street + house number
   * - "partial" — street only, or neighbourhood
   * - "none"    — natural object or no address available
   */
  addressConfidence?: "exact" | "partial" | "none";
  /** Allowed ONLY for non-addressable places (nature, parks, lakes). */
  fallbackCoordinates?: [number, number] | null;
  /** Why fallback coordinates are present; surfaced as a user-facing warning. */
  fallbackReason?: string | null;
  /** Free-form context (kept in case geocoder needs it). */
  description?: string;
  /** AI's own estimated visit duration / cost — passed through verbatim. */
  estimatedTime?: string;
  estimatedCost?: number;
  /** AI's category label — kept for backward-compat with export / chat UI. */
  category?: string;
}

// ── Resolver output ──────────────────────────────────────────────────────────

/**
 * A point on the map after server-side resolution.
 * Coordinates are guaranteed inside Belarus and source-traceable.
 */
export interface ResolvedRouteAddress {
  city?: string;
  street?: string;
  houseNumber?: string;
  country?: string;
  fullAddress?: string;
}

export interface ResolvedRoutePoint {
  /** Stable id (canonical id when known, hash otherwise). */
  id: string;
  /** Display name. */
  name: string;
  /** Canonical place id when matched. */
  placeId?: string;
  /** Structured address if the resolver could extract one. */
  address?: ResolvedRouteAddress;
  /** Always [lat, lng], always inside Belarus. */
  coordinates: LatLngTuple;
  /** Where coordinates came from. */
  source: "canonical" | "nominatim" | "fallback-ai" | "manual";
  /** How trustworthy the placement is. */
  accuracy: "exact" | "address" | "approximate" | "unknown";
  /** The query we sent to Nominatim (or canonical name lookup) — for diagnostics. */
  geocodingQuery?: string;
  /** OSM metadata if Nominatim was used. */
  osmId?: number;
  osmType?: string;
  /** Optional human-readable explanation shown next to the marker. */
  warning?: string;
  /** Pass-through fields preserved for the existing UI. */
  description?: string;
  category?: string;
  estimatedTime?: string;
  estimatedCost?: number;
}

// ── Client types ────────────────────────────────────────────────────────────

/**
 * The shape that travels over the wire and is persisted in tripsStore.
 *
 * Backwards-compatible: this is `RoutePoint` from `lib/groq.ts` augmented
 * with the resolver metadata. All UI consumers keep working because the new
 * fields are optional.
 */
export interface RoutePoint {
  name: string;
  description: string;
  coordinates: LatLngTuple;
  category: string;
  estimatedTime: string;
  estimatedCost?: number;
  placeId?: string;
  source?: "canonical" | "nominatim" | "fallback-ai" | "manual" | "ai";
  accuracy?: "exact" | "address" | "approximate" | "unknown";
  warning?: string;
  address?: ResolvedRouteAddress;
  osmId?: number;
  osmType?: string;
  geocodingQuery?: string;
}

/**
 * Build the search query we send to Nominatim. Priority:
 *   1. fullAddress
 *   2. country + city + street + houseNumber
 *   3. country + city + street
 *   4. (natural object) country + city + place name
 *   5. (natural object) country + place name
 *
 * We always prepend country to keep results anchored in Belarus.
 */
export function buildGeocodingQuery(p: AIRoutePlace): string | null {
  const name = p.name?.trim();
  const city = p.city?.trim();
  const street = p.street?.trim();
  const house = p.houseNumber?.trim();
  const country = p.country?.trim();
  const full = p.fullAddress?.trim();

  if (full) return full;

  const trailing: string[] = [];
  // For natural / non-street features, name is the most important flag.
  if (!street && name && (city || country)) trailing.push(name);

  const parts: string[] = [];
  if (country) parts.push(country);
  if (city) parts.push(city);
  if (street) {
    parts.push(house ? `${street}, ${house}` : street);
  }
  if (trailing.length > 0) parts.push(...trailing);

  if (parts.length === 0) return name ?? null;
  return parts.join(", ");
}

// ── Internal helpers ────────────────────────────────────────────────────────

/**
 * Normalise a free-form string for use as a stable lookup/dedupe key.
 * Lower-cased, punctuation stripped, whitespace collapsed.
 */
export function normKey(s: string | undefined | null): string {
  return (s ?? "")
    .toLowerCase()
    .replace(/[«»"'.,\-–—()\[\]\/!?]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}
