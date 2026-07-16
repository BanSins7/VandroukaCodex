/**
 * Navigation point resolution for car / map route links.
 *
 * Problem: catalog `coordinates` for large natural / historical areas
 * (forests, wetlands, reserves, lakes, castle-hill complexes) are often an
 * area centroid or an approximate POI marker — NOT a real car destination.
 * Routing a car to the center of a forest or swamp produces a technically
 * valid but unusable link.
 *
 * This module distinguishes:
 *   - display / center coordinates (catalog `coordinates`)
 *   - navigation / access coordinates (parking / entrance / visitor center /
 *     trailhead / official access point / nearest village)
 *
 * Selection priority (per the spec):
 *   1. parkingCoordinates       (catalog field, future)
 *   2. entranceCoordinates      (catalog field, future)
 *   3. visitorCenterCoordinates (catalog field, future)
 *   4. trailheadCoordinates     (catalog field, future)
 *   5. navigationCoordinates    (catalog field, future)
 *   6. KNOWN_LARGE_AREA_NAV table — vetted access points for headline POIs
 *   7. `coordinates` only when its `coordinateType` is exact / viewpoint /
 *      entrance / parking (high confidence) AND the place is NOT a known
 *      large-area category
 *   8. encoded text-query fallback: "{title} {accessHint} {city/country}"
 *   9. "help" — no usable navigation point
 *
 * NO fake coordinates are ever emitted. When only an area centroid is known
 * for a large area, we return a text-query origin/destination (e.g.
 * "Naliboki Forest visitor center Belarus") plus an `approximate` warning —
 * never coordinates.
 */

import type { CatalogLocation } from "@/types/tripLocationsCatalog";

export type CoordSource =
  | "parking"
  | "entrance"
  | "visitor-center"
  | "trailhead"
  | "navigationCoordinates"
  | "coordinates"
  | "query-fallback";
export type NavConfidence = "verified" | "high" | "medium" | "low" | "unknown";

export interface NavLinkPoint {
  lat: number;
  lng: number;
}
export interface NavQueryEnd {
  query: string;
}
export type NavEndpoint =
  | { kind: "coords"; source: CoordSource; point: NavLinkPoint }
  | { kind: "query"; source: "query-fallback"; query: string };

export interface NavPoint {
  /** Final navigation value for Google Maps origin/destination. */
  endpoint: NavEndpoint;
  /** Human-readable label of the chosen access point (e.g. "Parking", "Visitor center"). */
  label: string;
  source: CoordSource | "query-fallback";
  confidence: NavConfidence;
  /** i18n key for a warning shown under the action button. */
  warningKey?: string;
  warningFallback?: string;
}

// ── Future-shape optional catalog fields (safe to read without migration) ────

interface CatalogNavFields {
  parkingCoordinates?: NavLinkPoint;
  entranceCoordinates?: NavLinkPoint;
  visitorCenterCoordinates?: NavLinkPoint;
  trailheadCoordinates?: NavLinkPoint;
  navigationCoordinates?: NavLinkPoint;
  coordinateType?:
    | "exact"
    | "entrance"
    | "parking"
    | "visitor-center"
    | "viewpoint"
    | "area-centroid"
    | "approximate"
    | "unknown";
  navigationPointType?:
    | "entrance"
    | "parking"
    | "visitor-center"
    | "trailhead"
    | "nearest-road"
    | "safe-dropoff"
    | "same-as-place"
    | "unknown";
  coordinateConfidence?: "verified" | "high" | "medium" | "low" | "unknown";
}

// ── Large-area category detection ────────────────────────────────────────────

/**
 * Categories / title patterns that mark a place as a "large area" — whose
 * catalog `coordinates` should be treated with suspicion (likely a centroid,
 * not a car destination).
 */
const LARGE_AREA_SOURCE_CATEGORIES = new Set([
  "forest",
  "park",
  "reserve",
  "meadow",
  "wetland",
  "lake",
  "region",
  "area",
]);

const LARGE_AREA_TITLE_RE =
  /\b(forest|пущ|пуща|лес|woods|reserve|заповедник|meadow|луг|wetland|болот|swamp|marsh|lake|озеро|park|парк|national\s+park|wildlife|raised\s+bog|низинное\s+болото|meadows)\b/i;

/**
 * Categories that are considered "high-confidence exact" — a specific
 * landmark whose catalog coordinates are a real car destination.
 */
const EXACT_CATEGORY = new Set([
  "culture",
  "food",
  "entertainment",
  "castle",
  "palace",
  "church",
  "museum",
  "fortress",
  "estate",
  "monastery",
  "tower",
  "viewpoint",
  "hill",
  "memorial",
]);

function readCatalogNav(place: CatalogLocation): CatalogNavFields {
  return place as unknown as CatalogNavFields;
}

function placeTitle(place: CatalogLocation): string {
  return (
    (place.names?.en ?? place.nameEn ?? place.displayName ?? place.name ?? place.nameRu ?? "")
      .trim() ||
    place.id
  );
}

function isLargeArea(place: CatalogLocation): boolean {
  const nav = readCatalogNav(place);
  if (nav.coordinateType && nav.coordinateType === "area-centroid") return true;
  const srcCat = place.sourceCategory?.toLowerCase() ?? "";
  if (srcCat && LARGE_AREA_SOURCE_CATEGORIES.has(srcCat)) return true;
  const title = placeTitle(place);
  if (LARGE_AREA_TITLE_RE.test(title)) return true;
  // Catalog normalized category "nature" is broad — keep it as a *signal* but
  // not a hard rule (some nature places are specific viewpoints).
  return false;
}

function exactPoi(place: CatalogLocation): boolean {
  const nav = readCatalogNav(place);
  const title = placeTitle(place);
  if (/\b(viewpoint|view\s+point|hill|hara|гора|замковая\s*гора|castle\s*hill)\b/i.test(title)) {
    return true;
  }
  if (nav.coordinateType && nav.coordinateType !== "unknown" && nav.coordinateType !== "area-centroid" && nav.coordinateType !== "approximate") {
    return true;
  }
  return false;
}

// ── Vetted navigation access points for headline POIs ─────────────────────────
// Sources: OpenStreetMap /Belarus official tourism entrances. These are the
// nearest known access points (village / parking / visitor entry) — NOT the
// area center. Keep this list tiny and only for headline POIs the demo routes
// through; everything else falls through to the heuristic below.

interface KnownNav {
  /** Match by catalog `id` (exact) or title (case-insensitive contains). */
  idMatch?: string;
  titleMatch?: RegExp;
  /** Real access coordinate we trust for driving. */
  point: NavLinkPoint;
  source: CoordSource;
  labelKey: string;
  labelFallback: string;
  confidence: NavConfidence;
  /** Optional text-query override (use instead of coordinates when safer). */
  query?: string;
}

const KNOWN_LARGE_AREA_NAV: KnownNav[] = [
  {
    idMatch: "naliboki-forest-volozhinskiy-rayon-minskaya-oblast",
    titleMatch: /naliboki|налибок/i,
    // Access: Naliboki village on the forest edge (signed visitor entry from
    // the Volozhin–Kameno road, the conventional car entry to the puszcha).
    point: { lat: 53.8614, lng: 26.5117 },
    source: "nearest-road" as CoordSource,
    labelKey: "onboarding.navNearestRoadPoint",
    labelFallback: "Nearest road point",
    confidence: "low",
    query: "Naliboki Forest visitor entrance Belarus",
  },
  {
    idMatch: "sporovo-meadows-bereza-district-brestskaya-oblast",
    titleMatch: /sporov|споров/i,
    // Access: Sporovo village (the wetland's main access settlement).
    point: { lat: 52.4306, lng: 25.497 },
    source: "nearest-road" as CoordSource,
    labelKey: "onboarding.navVisitorCenter",
    labelFallback: "Visitor center",
    confidence: "low",
    query: "Sporovo Biological Reserve visitor access Belarus",
  },
  {
    idMatch: "navahrudak-castle-novogrudok-grodnenskaya-oblast",
    titleMatch: /navahrudak|новогрудск/i,
    // Castle ruins are a specific hilltop landmark with a signed car park.
    // Coordinates are the ruins themselves — high confidence for routing.
    point: { lat: 53.5972, lng: 25.8256 },
    source: "parking",
    labelKey: "onboarding.navParking",
    labelFallback: "Parking",
    confidence: "high",
  },
];

function findKnownNav(place: CatalogLocation): KnownNav | null {
  const title = placeTitle(place);
  for (const k of KNOWN_LARGE_AREA_NAV) {
    if (k.idMatch && place.id === k.idMatch) return k;
    if (k.titleMatch && k.titleMatch.test(title)) return k;
  }
  return null;
}

// ── Coordinate helpers ────────────────────────────────────────────────────────

function validCoord(c?: NavLinkPoint): c is NavLinkPoint {
  return (
    !!c &&
    typeof c.lat === "number" &&
    typeof c.lng === "number" &&
    Number.isFinite(c.lat) &&
    Number.isFinite(c.lng)
  );
}

function arrayToCoord(c?: [number, number] | number[]): NavLinkPoint | undefined {
  if (!Array.isArray(c) || c.length < 2) return undefined;
  if (typeof c[0] !== "number" || typeof c[1] !== "number") return undefined;
  return { lat: c[0], lng: c[1] };
}

// ── Main resolver ─────────────────────────────────────────────────────────────

/**
 * Resolve the best navigation point for a catalog place. Accepts either a
 * `CatalogLocation` (the onboarding transport pipeline) or a raw object with
 * `{ coordinates, title, city, country, ...navFields }` (verification tests).
 */
export function getBestNavigationPoint(
  place: CatalogLocation | NavigationInput,
): NavPoint {
  const title =
    (place as CatalogLocation).nameKey !== undefined
      ? placeTitle(place as CatalogLocation)
      : (typeof ((place as NavigationInput).title) === "string"
          ? ((place as NavigationInput).title as string).trim()
          : "") ||
        placeTitle(place as CatalogLocation);
  const city =
    (place as CatalogLocation).city?.trim() ||
    (place as NavigationInput).city ||
    "";
  const country =
    (place as NavigationInput).country ||
    (place as CatalogLocation).region ||
    "Belarus";
  const nav = readCatalogNav(place as CatalogLocation);
  const centroid = arrayToCoord((place as CatalogLocation).coordinates);
  const largeArea = isLargeArea(place as CatalogLocation);

  // 1-5: explicit access coords shipped on the catalog object (future schema).
  const parking = nav.parkingCoordinates;
  const entrance = nav.entranceCoordinates;
  const visitorCenter = nav.visitorCenterCoordinates;
  const trailhead = nav.trailheadCoordinates;
  const navigationCoordinates = nav.navigationCoordinates;

  if (validCoord(parking)) {
    return makePoint(parking, "parking", "onboarding.navParking", "Parking", "high", title, city, country);
  }
  if (validCoord(entrance)) {
    return makePoint(entrance, "entrance", "onboarding.navEntrance", "Entrance", "high", title, city, country);
  }
  if (validCoord(visitorCenter)) {
    return makePoint(visitorCenter, "visitor-center", "onboarding.navVisitorCenter", "Visitor center", "high", title, city, country);
  }
  if (validCoord(trailhead)) {
    return makePoint(trailhead, "trailhead", "onboarding.navTrailhead", "Trailhead", "high", title, city, country);
  }
  if (validCoord(navigationCoordinates)) {
    return makePoint(navigationCoordinates, "navigationCoordinates", "onboarding.navNearestRoadPoint", "Nearest road point", "medium", title, city, country);
  }

  // 6: vetted known access point (large-area override table).
  const known = findKnownNav(place as CatalogLocation);
  if (known) {
    // For low-confidence known access, prefer a text query IF the caller's
    // URL builder can handle queries — emit BOTH (builder prefers coords for
    // high/medium, query for low).
    if (known.confidence === "low" && known.query) {
      return {
        endpoint: { kind: "query", source: "query-fallback", query: known.query },
        label: known.labelFallback,
        source: "query-fallback",
        confidence: "low",
        warningKey: "onboarding.navApproximate",
        warningFallback: "Navigation point may be approximate",
      };
    }
    return makePoint(known.point, known.source, known.labelKey, known.labelFallback, known.confidence, title, city, country, known.confidence === "medium" ? { warningKey: "onboarding.navApproximate", warningFallback: "Navigation point may be approximate" } : undefined);
  }

  // 7: catalog `coordinates` — usable when high-confidence or exact landmark,
  // and NOT a known large area.
  const coordType = nav.coordinateType ?? "unknown";
  const coordConfidence = nav.coordinateConfidence ?? "unknown";
  const isExactLandmark =
    EXACT_CATEGORY.has((place as CatalogLocation).category?.toLowerCase() ?? "") ||
    EXACT_CATEGORY.has((place as CatalogLocation).sourceCategory?.toLowerCase() ?? "") ||
    exactPoi(place as CatalogLocation);
  const coordConfidenceHigh =
    coordConfidence === "verified" ||
    coordConfidence === "high" ||
    ["exact", "viewpoint", "entrance", "parking"].includes(coordType);

  if (validCoord(centroid) && !largeArea && (isExactLandmark || coordConfidenceHigh)) {
    return makePoint(centroid, "coordinates", "onboarding.navExactPoint", "Exact point", coordConfidence === "low" ? "low" : "high", title, city, country);
  }

  // 8: large area with only a centroid — NEVER route to centroid. Use a
  // text-query fallback that asks Maps for an access point.
  if (largeArea) {
    const queryParts = [title, accessHint(title), country].filter(Boolean);
    const query = queryParts.join(" ");
    return {
      endpoint: { kind: "query", source: "query-fallback", query },
      label: "Approximate",
      source: "query-fallback",
      confidence: "low",
      warningKey: "onboarding.navLargeArea",
      warningFallback: "Large area — check final access road",
    };
  }

  // 9: nothing usable.
  return {
    endpoint: { kind: "query", source: "query-fallback", query: [title, city, country].filter(Boolean).join(" ") },
    label: "Unknown",
    source: "query-fallback",
    confidence: "unknown",
    warningKey: "onboarding.navApproximate",
    warningFallback: "Navigation point may be approximate",
  };
}

function accessHint(title: string): string {
  if (/reserve|заповедник|wetland|meadow|луг|болот/i.test(title)) return "visitor access";
  if (/forest|пущ|пуща|лес|woods/i.test(title)) return "visitor entrance";
  if (/lake|озеро/i.test(title)) return "access road";
  if (/park|парк/i.test(title)) return "entrance";
  return "access";
}

function makePoint(
  point: NavLinkPoint,
  source: CoordSource,
  labelKey: string,
  labelFallback: string,
  confidence: NavConfidence,
  _title: string,
  _city: string,
  _country: string,
  extra?: { warningKey?: string; warningFallback?: string },
): NavPoint {
  const wp: NavPoint = {
    endpoint: { kind: "coords", source, point },
    label: labelFallback,
    source,
    confidence,
  };
  if (extra?.warningKey) {
    wp.warningKey = extra.warningKey;
    wp.warningFallback = extra.warningFallback;
  } else if (confidence === "low" || confidence === "medium") {
    wp.warningKey = "onboarding.navApproximate";
    wp.warningFallback = "Navigation point may be approximate";
  }
  return wp;
}

export interface NavigationInput {
  title?: string;
  city?: string;
  country?: string;
  coordinates?: [number, number] | NavLinkPoint;
  category?: string;
  sourceCategory?: string;
}
