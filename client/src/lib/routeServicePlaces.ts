/**
 * Onboarding / route planning service-stop resolver.
 *
 * Returns ONE lodging and ONE food place per route attraction — both with
 * REAL human-readable names (lodging from OpenStreetMap Overpass, food from
 * the project's own catalog `food` category). The caller feeds these into
 * `buildRoutePlanFromPlaces` so the route map and the onboarding stop list
 * show actual place names instead of the legacy "Lunch near <area>" /
 * "Accommodation near <area>" placeholders.
 *
 * The resolver de-duplicates selected food names across the batch so each
 * attraction gets a distinct nearby restaurant. De-duplication keeps the
 * generator idempotent: the same route attractions produce the same service
 * stops.
 */

import {
  fetchCatalogFoodNear,
  catalogDisplayName,
} from "@/lib/catalogLocations";
import {
  fetchLodgingPerStop,
  type LodgingPlace,
} from "@/lib/osmOverpass";
import type { CatalogLocation } from "@/types/tripLocationsCatalog";
import type { RoutePlaceInput } from "@/lib/tripLocationRouteSync";

export interface ServiceStopPlaces {
  /** Lodging from OSM Overpass (with real name), or null when unavailable. */
  lodging: LodgingPlace | null;
  /** Food from project catalog (with real name), or null when none nearby. */
  food: CatalogLocation | null;
}

export interface ServiceStopPlaceInput extends RoutePlaceInput {
  /** Attraction placeId this service stop is anchored to. */
  anchorId: string;
  kind: "lodging" | "food";
  /** Optional average-check / price brief (e.g. "~120 BYN") rendered in the
   * onboarding stop list as secondary grey text under the service name. */
  priceLabel?: string;
}

/**
 * Resolve one lodging + one food place per route attraction anchor.
 *
 * @param anchors Route attraction places — coordinates + names drive the lookup.
 * @param locale  "ru" / "en" / "be" / "zh" for localized OSM/catalog names.
 * @returns Array aligned 1:1 with `anchors`. Each item carries the resolved
 * service-stop inputs (with REAL names ready to plug into
 * `buildRoutePlanFromPlaces` via its `places` array).
 */
export async function resolveServiceStopsForRoute(
  anchors: ReadonlyArray<{
    id: string;
    name: string;
    coordinates: [number, number];
  }>,
  locale = "ru",
): Promise<{ perAnchor: ServiceStopPlaces[]; inputs: ServiceStopPlaceInput[] }> {
  if (anchors.length === 0) {
    return { perAnchor: [], inputs: [] };
  }

  // ── Lodging (OSM Overpass) ──────────────────────────────────────────────
  const lodgingPerAnchor = await fetchLodgingPerStop(
    anchors.map((a) => a),
    { locale, radiusMeters: 20000, limit: 12 },
  );

  // ── Food (project catalog) ──────────────────────────────────────────────
  // Fetch catalog food near EACH anchor independently so every attraction gets
  // food picked from its own vicinity — not a single pool biased to whichever
  // anchor happened to seed it. De-duplicate selected food names across the
  // batch so each attraction still gets a distinct nearby restaurant.
  const usedFoodNames = new Set<string>();
  const foodPerAnchor: (CatalogLocation | null)[] = [];

  for (const anchor of anchors) {
    let foodPool: CatalogLocation[] = [];
    try {
      foodPool = await fetchCatalogFoodNear(anchor.coordinates, 36);
    } catch (err) {
      console.warn("[serviceStops] fetchCatalogFoodNear failed:", err);
    }
    if (foodPool.length === 0) {
      foodPerAnchor.push(null);
      continue;
    }
    const ranked = [...foodPool]
      .filter((place) => !usedFoodNames.has(catalogDisplayName(place, locale).toLowerCase()))
      .sort(
        (a, b) =>
          haversineKmLocal(anchor.coordinates, a.coordinates) -
          haversineKmLocal(anchor.coordinates, b.coordinates),
      );
    const picked = ranked[0] ?? null;
    if (picked) {
      usedFoodNames.add(catalogDisplayName(picked, locale).toLowerCase());
    }
    foodPerAnchor.push(picked);
  }

  const perAnchor: ServiceStopPlaces[] = anchors.map((_, idx) => ({
    lodging: lodgingPerAnchor[idx] ?? null,
    food: foodPerAnchor[idx] ?? null,
  }));

  // ── Build RoutePlaceInput[] for `buildRoutePlanFromPlaces` ──────────────
  const inputs: ServiceStopPlaceInput[] = [];
  anchors.forEach((anchor, idx) => {
    const { lodging, food } = perAnchor[idx] ?? { lodging: null, food: null };
    // Average check (BYN) for the chip row. Lodging from OSM lacks pricing —
    // fall back to the per-night estimate used by the rest of the route
    // planner. For food, prefer catalog entryFee, then the catalog price
    // string (if not a placeholder), else ~25 BYN (~LUNCH_PER_PERSON_BYN).
    if (food) {
      const foodPrice = food.entryFee != null && food.entryFee > 0
        ? `${food.entryFee} BYN`
        : food.price && !/уточнять|уточнять/i.test(food.price)
          ? food.price
          : "~25 BYN";
      inputs.push({
        id: food.id,
        anchorId: anchor.id,
        kind: "food",
        name: catalogDisplayName(food, locale) || anchor.name,
        description: food.description || "",
        coordinates: food.coordinates,
        city: food.city,
        region: food.region,
        type: "restaurant",
        priceLabel: foodPrice,
      });
    }
    if (lodging) {
      inputs.push({
        id: lodging.id,
        anchorId: anchor.id,
        kind: "lodging",
        name: lodging.name,
        description: "",
        coordinates: lodging.coordinates,
        type: "accommodation",
        priceLabel: "~120 BYN / night",
      });
    }
  });

  return { perAnchor, inputs };
}

function haversineKmLocal(
  a: [number, number],
  b: [number, number],
): number {
  const R = 6371;
  const dLat = ((b[0] - a[0]) * Math.PI) / 180;
  const dLon = ((b[1] - a[1]) * Math.PI) / 180;
  const sinLat = Math.sin(dLat / 2);
  const sinLon = Math.sin(dLon / 2);
  const h =
    sinLat * sinLat +
    Math.cos((a[0] * Math.PI) / 180) *
      Math.cos((b[0] * Math.PI) / 180) *
      sinLon *
      sinLon;
  return R * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}
