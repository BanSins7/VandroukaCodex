/**
 * Kiwitaxi transfer link resolver — root-cause fix for broken taxi links.
 *
 * WHY THIS EXISTS:
 *   The previous implementation built
 *     `https://kiwaxi.com/en/search?from=$TITLE&to=$TITLE`
 *   from raw attraction titles ("MTZ Industrial Tour", "Trostents Memorial
 *   Complex"). Research on the live site showed:
 *     - `https://kiwitaxi.com/en/search?from=A&to=B`  -> HTTP 404
 *     - `/en/transfers/<city>`, `/en/transfer/<from>-to-<to>`, `/en/taxi/...`
 *       all either 404 or silently render the generic landing page (no
 *       route-specific results).
 *   So NO deterministic from→to deeplink format exists on the public Kiwitaxi
 *   site that a third-party app can safely construct. The only safe target is
 *   the generic Kiwitaxi landing page in the user's language.
 *
 * WHAT THIS MODULE DOES:
 *   1. `resolveTaxiLocation(point)` — maps a route point to a taxi-safe
 *      pickup/dropoff descriptor with a confidence level. Attraction titles
 *      are never assumed to be taxi-safe; the canonical city is preferred.
 *   2. `buildKiwitaxiTransferAction(...)` — central validated action builder.
 *      - Returns `actionType: "kiwitaxi"` with the generic landing-page link
 *        ONLY when at least one endpoint is a real city/airport (so the user
 *        lands on Kiwitaxi and types their route in the on-site widget).
 *      - Returns `"map"` for same-city routes (the user is better served by
 *        a local map/taxi link than by a transfer provider that does not
 *        support arbitrary inner-city attraction-to-attraction deeplinks).
 *      - Returns `"help"` / `"unavailable"` for unknown or unsuitable points.
 *
 * No fake `from=`/`to=` query params are ever emitted. No attraction title
 * is ever put into a Kiwitaxi URL.
 */

import { resolveTransportNode, type TransportNode } from "@/lib/transportNodeResolver";
import { resolveIATA } from "@/lib/bookingUrls";

// ── Types ─────────────────────────────────────────────────────────────────────

export type TaxiConfidence =
  | "airport"
  | "city"
  | "coordinates"
  | "poi-title"
  | "unknown";

export interface TaxiLocation {
  displayName: string;
  safeSearchName?: string;
  address?: string;
  city?: string;
  region?: string;
  country?: string;
  coordinates?: { lat: number; lng: number };
  providerLocationId?: string;
  confidence: TaxiConfidence;
  canUseForKiwitaxi: boolean;
  warning?: string;
}

export type TransferActionType = "kiwitaxi" | "map" | "help" | "unavailable";

export interface KiwitaxiTransferAction {
  actionType: TransferActionType;
  actionLabelKey: string;
  actionLabelFallback: string;
  actionUrl: string | null;
  isValid: boolean;
  warning?: string;
  warningKey?: string;
  warningFallback?: string;
  fromResolved: TaxiLocation;
  toResolved: TaxiLocation;
}

// ── Known airport tokens (used to mark endpoints as airport-grade) ────────────
// A label/city matches an airport only when it contains one of these tokens.
// We use the EXISTING bookingUrls IATA map via `resolveIATA`, plus a few
// human-readable airport-name tokens, to detect an airport endpoint.

const AIRPORT_TOKENS = [
  "airport", "аэропорт", "аэрапорт", "léport",
  "minsk national airport", "minsk airport",
  "национальный аэропорт минск", "аэропорт минск",
  "msq", // IATA — resolveIATA returns MSQ
];

function normalize(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/ё/g, "е")
    .replace(/[(),]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function isAirportLike(label: string, node: TransportNode): boolean {
  const norm = normalize(label);
  if (!norm) return false;
  if (AIRPORT_TOKENS.some((tok) => norm.includes(tok))) return true;
  // 3-letter all-caps IATA label that is resolvable → airport
  if (/^[a-z]{3}$/i.test(label.trim()) && resolveIATA(label.trim(), "") !== "") {
    return true;
  }
  // Node's canonical city could itself be an airport hub code (very rare).
  return false;
}

// ── Resolver ──────────────────────────────────────────────────────────────────

/**
 * Map a route point (attraction / POI / external origin / stop) to a
 * taxi-safe pickup/dropoff descriptor.
 *
 * Rules (root-cause fix):
 *   - Attraction titles are NEVER assumed to be taxi-safe.
 *   - City wins first (catalog ships city, or resolver maps a known POI).
 *   - Airport names / IATA codes are marked with the highest confidence.
 *   - A bare POI title with no city → "poi-title" / `canUseForKiwitaxi=false`.
 *   - Points that resolve to a city confidence of "fallback"/"unknown" are
 *     marked unknown and cannot trigger a Kiwitaxi link.
 *
 * This function is synchronous and never makes a network call (no geocoding
 * per render); it piggybacks on the shared `resolveTransportNode` cache.
 */
export function resolveTaxiLocation(
  point: unknown,
): TaxiLocation {
  const node = resolveTransportNode(point as TransportNode | string | null);
  const city = node.city;
  const country = node.country;
  const coordinates = node.coordinates;
  const displayName =
    node.displayName || city || (typeof point === "string" ? point : "") || "";

  // 1. Airport-grade (highest confidence).
  if (isAirportLike(displayName, node) || isAirportLike(city ?? "", node)) {
    const safeName = city || displayName.split(",")[0] || displayName;
    return {
      displayName,
      safeSearchName: safeName,
      city,
      country,
      coordinates,
      confidence: "airport",
      canUseForKiwitaxi: true,
    };
  }

  // 2. A canonical city was resolved (either provided or via attraction map).
  if (city) {
    return {
      displayName,
      safeSearchName: city,
      city,
      country,
      coordinates,
      confidence: "city",
      canUseForKiwitaxi: true,
    };
  }

  // 3. Coordinates but no city match — usable for ride-hailing *in theory*,
  //    but Kiwitaxi does not expose a coordinate-based deeplink, so this is
  //    NOT usable for our generated link.
  if (coordinates) {
    return {
      displayName,
      city,
      country,
      coordinates,
      confidence: "coordinates",
      canUseForKiwitaxi: false,
      warning: "no-city-from-coordinates",
    };
  }

  // 4. Only a raw POI title ( "/some/museum" ), no city, no coords.
  const labelish =
    (typeof point === "object" && point && "label" in (point as Record<string, unknown>)
      ? String((point as { label?: unknown }).label ?? "")
      : typeof point === "string"
      ? point
      : "") || displayName;
  if (labelish.trim()) {
    return {
      displayName: labelish,
      city,
      country,
      coordinates,
      confidence: "poi-title",
      canUseForKiwitaxi: false,
      warning: "raw-poi-title-not-taxi-safe",
    };
  }

  // 5. Nothing to go on.
  return {
    displayName: "",
    city,
    country,
    coordinates,
    confidence: "unknown",
    canUseForKiwitaxi: false,
    warning: "empty-input",
  };
}

// ── Same-city detection ───────────────────────────────────────────────────────

function sameCity(a: TaxiLocation, b: TaxiLocation): boolean {
  if (!a.city || !b.city) return false;
  return a.city.toLowerCase() === b.city.toLowerCase();
}

// ── Helpers ───────────────────────────────────────────────────────────────────

const KIWITAXI_LANG_PATH: Record<string, string> = {
  en: "/en",
  zh: "/en", // Kiwitaxi has no zh; fall back to English.
  be: "/en", // No Belarusian; use English.
  ru: "/ru",
};

function kiwitaxiLandingUrl(locale?: string): string {
  const key = (locale ?? "ru").slice(0, 2).toLowerCase();
  const segment = KIWITAXI_LANG_PATH[key] ?? "/en";
  return `https://kiwitaxi.com${segment}`;
}

function buildGoogleRouteUrl(
  fromLabel: string,
  toLabel: string,
  travelmode: "driving" | "transit" = "driving",
): string {
  const params = new URLSearchParams({
    api: "1",
    origin: fromLabel,
    destination: toLabel,
    travelmode,
  });
  return `https://www.google.com/maps/dir/?${params.toString()}`;
}

// ── Central builder ───────────────────────────────────────────────────────────

/**
 * Build the validated taxi-transfer action for a segment.
 *
 * Result cases (matches the spec's actionType taxonomy):
 *   - "kiwitaxi"    — at least one endpoint is city/airport-grade and the
 *                     pair is NOT same-city. Action url is the generic
 *                     Kiwitaxi landing page in the user's language; the
 *                     user types their specific route on Kiwitaxi itself.
 *   - "map"         — same-city pair (e.g. Minsk attraction → Minsk
 *                     attraction). Kiwitaxi does not support arbitrary
 *                     inner-city attraction-to-attraction deeplinks, so we
 *                     hand the user a Google Maps route instead. No fake
 *                     Kiwitaxi URL is ever rendered.
 *   - "help"        — origin/destination couldn't be resolved to a usable
 *                     city/airport (low confidence). Show "Available with
 *                     our help". No link.
 *   - "unavailable" — both endpoints empty / unknown. No link, no provider.
 *
 * No `from=`/`to=` query params are ever appended to the Kiwitaxi URL.
 */
export function buildKiwitaxiTransferAction(
  fromPoint: unknown,
  toPoint: unknown,
  locale: string = "ru",
): KiwitaxiTransferAction {
  const fromResolved = resolveTaxiLocation(fromPoint);
  const toResolved = resolveTaxiLocation(toPoint);

  const fromLabel = fromResolved.displayName || fromResolved.city || "";
  const toLabel = toResolved.displayName || toResolved.city || "";

  // Case 4: nothing usable on either side.
  if (!fromLabel && !toLabel) {
    return {
      actionType: "unavailable",
      actionLabelKey: "onboarding.transportActionUnavailable",
      actionLabelFallback: "Not available yet",
      actionUrl: null,
      isValid: false,
      warningKey: "onboarding.transportTaxiInvalidRoute",
      warningFallback: "We could not build a reliable taxi link for this segment.",
      fromResolved,
      toResolved,
    };
  }

  // Case "map": same-city pair — definitely not a transfer provider use case.
  // BUT: an airport is part of its city's transit, yet "airport -> city
  // centre" is the canonical airport-transfer use case for Kiwitaxi and must
  // NOT collapse into the local-route fallback. So we only apply the same-city
  // fallback when NEITHER endpoint is airport-grade.
  if (sameCity(fromResolved, toResolved) &&
      fromResolved.confidence !== "airport" &&
      toResolved.confidence !== "airport") {
    const actionUrl = buildGoogleRouteUrl(fromLabel, toLabel, "driving");
    return {
      actionType: "map",
      actionLabelKey: "onboarding.transportActionLocalRoute",
      actionLabelFallback: "Open map route",
      actionUrl,
      isValid: true,
      warningKey: "onboarding.transportSameCityTaxi",
      warningFallback: "Same-city route — use local taxi or map",
      fromResolved,
      toResolved,
    };
  }

  // Case "help": origin OR destination is unresolved / low-confidence.
  if (!fromResolved.canUseForKiwitaxi || !toResolved.canUseForKiwitaxi) {
    return {
      actionType: "help",
      actionLabelKey: "onboarding.transportActionHelp",
      actionLabelFallback: "Available with our help",
      actionUrl: null,
      isValid: false,
      warningKey: "onboarding.transportTaxiInvalidRoute",
      warningFallback: "We could not build a reliable taxi link for this segment.",
      fromResolved,
      toResolved,
    };
  }

  // Case "kiwitaxi": both ends are city/airport-grade and not same-city.
  // Send the user to the generic Kiwitaxi landing page — they enter the
  // actual route in the on-site widget. No fake from/to query params.
  return {
    actionType: "kiwitaxi",
    actionLabelKey: "onboarding.transportActionOpenKiwitaxi",
    actionLabelFallback: "Open Kiwitaxi",
    actionUrl: kiwitaxiLandingUrl(locale),
    isValid: true,
    fromResolved,
    toResolved,
  };
}

/**
 * Legacy back-compat shim — REMOVED.
 *
 * The real `generateTransferBookingUrl` lives in `@/lib/bookingUrls.ts` (kept
 * there so the BookingHub form's existing wiring stays intact). After the
 * root-cause fix, it no longer appends unsafe `from=`/`to=` query params and
 * instead returns the generic Kiwitaxi landing page in the user's language.
 * The validated builder in this file (`buildKiwitaxiTransferAction`) is what
 * onboarding / dashboard route segments use for their taxi action button.
 */
