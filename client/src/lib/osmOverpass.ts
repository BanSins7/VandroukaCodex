/**
 * OpenStreetMap Overpass API helper.
 *
 * Fetches real lodging places (hotels, hostels, guest houses, apartments,
 * motels) near geographic coordinates. Returns the property-tagged name and
 * the OSM node coordinates so the onboarding route generator can attach a
 * real, human-readable lodging stop per route attraction instead of the old
 * "Accommodation near <area>" placeholder.
 *
 * Two mirrors are tried in order to be robust against Outage / 406.
 *   - https://maps.mail.ru/osm/tools/overpass/api/interpreter  (verified)
 *   - https://overpass-api.de/api/interpreter                   (canonical)
 *
 * Reference: https://wiki.openstreetmap.org/wiki/Overpass_API
 */

export interface LodgingPlace {
  /** Stable synthetic id (osm-<type>-<id>) used by the catalog cache. */
  id: string;
  name: string;
  coordinates: [number, number];
  /** OSM tourism tag value (hotel, hostel, guest_house, apartment, motel). */
  kind: string;
  /** OSM node id (for de-dup). */
  osmId: number;
}

export interface FoodPlace {
  id: string;
  name: string;
  coordinates: [number, number];
  kind: string;
  osmId: number;
}

const OVERPASS_ENDPOINTS = [
  "https://maps.mail.ru/osm/tools/overpass/api/interpreter",
  "https://overpass-api.de/api/interpreter",
];

const LODGING_TAG_VALUES = "hotel|hostel|guest_house|apartment|motel";

interface OverpassElementShort {
  type: "node" | "way" | "relation";
  id: number;
  lat?: number;
  lon?: number;
  center?: { lat: number; lon: number };
  tags?: Record<string, string>;
}

interface OverpassResponse {
  elements?: OverpassElementShort[];
}

const NOMINATIM_USER_AGENT_FALLBACK = "Vandrouka/1.0";

function pickLocaleName(
  tags: Record<string, string>,
  locale: string,
): string {
  if (!tags) return "";
  // Prefer localized Russian / Belarusian / English names; fall back to default.
  const langMap: Record<string, string> = {
    ru: "name:ru",
    be: "name:be",
    en: "name:en",
    zh: "name:zh",
  };
  const localizedName = tags[langMap[locale] ?? "name:ru"];
  if (localizedName && localizedName.trim()) return localizedName.trim();
  return tags.name?.trim() ?? "";
}

function haversineKm(a: [number, number], b: [number, number]): number {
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

function pickEndpoint(): string {
  // Round-robin select between two endpoints so a single failing endpoint
  // doesn't break the route generator. Mirrors are tried sequentially if
  // the first one rejects.
  return OVERPASS_ENDPOINTS[0];
}

async function fetchOverpass(
  query: string,
  timeoutMs = 12000,
): Promise<OverpassElementShort[]> {
  const headers: Record<string, string> = {
    "Content-Type": "application/x-www-form-urlencoded",
    Accept: "application/json",
  };

  let lastError: unknown;
  for (const endpoint of OVERPASS_ENDPOINTS) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);
      try {
        const response = await fetch(endpoint, {
          method: "POST",
          headers,
          body: `data=${encodeURIComponent(query)}`,
          signal: controller.signal,
          mode: "cors",
        });
        if (!response.ok) {
          lastError = new Error(`Overpass ${endpoint} -> ${response.status}`);
          continue;
        }
        const data = (await response.json()) as OverpassResponse;
        return data.elements ?? [];
      } finally {
        clearTimeout(timer);
      }
    } catch (err) {
      lastError = err;
    }
  }
  console.warn("[overpass] all endpoints failed:", lastError);
  return [];
}

/**
 * Fetch the nearest lodging place (hotel / hostel / guest house / etc.) near
 * `coordinates`. Returns ONE place — the closest to the anchor by
 * haversine distance. Returns null when no suitable OSM object is found or
 * the network is unavailable.
 *
 * @param coordinates Anchor lat/lng (e.g. the route attraction coords).
 * @param options.radiusMeters Search radius in meters (default 15 km).
 * @param options.limit       Max results from Overpass (default 25 — keeps the response small).
 * @param options.excludeNames Names already used by other attractions (avoid duplicate).
 */
export async function fetchNearestLodging(
  coordinates: [number, number],
  options: {
    radiusMeters?: number;
    limit?: number;
    locale?: string;
    excludeNames?: ReadonlyArray<string>;
  } = {},
): Promise<LodgingPlace | null> {
  const radius = options.radiusMeters ?? 15000;
  const limit = options.limit ?? 25;
  const locale = options.locale ?? "ru";

  if (typeof window !== "undefined") {
    try {
      const response = await fetch("/api/places/lodging", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          coordinates,
          radiusMeters: radius,
          limit,
          locale,
          excludeNames: options.excludeNames ?? [],
        }),
      });
      if (!response.ok) return null;
      const data = (await response.json()) as { lodging?: LodgingPlace | null };
      return data.lodging ?? null;
    } catch (error) {
      console.warn("[overpass] lodging proxy failed:", error);
      return null;
    }
  }

  const query =
    `[out:json][timeout:25];` +
    `(node["tourism"~"^(${LODGING_TAG_VALUES})$"](around:${radius},${coordinates[0]},${coordinates[1]});` +
    `way["tourism"~"^(${LODGING_TAG_VALUES})$"](around:${radius},${coordinates[0]},${coordinates[1]}););` +
    `out tags center ${limit};`;

  const elements = await fetchOverpass(query);
  if (elements.length === 0) return null;

  const excludeLower = new Set(
    (options.excludeNames ?? []).map((n) => n.toLowerCase().trim()),
  );

  const candidates: LodgingPlace[] = elements
    .map((el) => {
      const tags = el.tags ?? {};
      const name = pickLocaleName(tags, locale);
      if (!name) return null;
      const lat = el.lat ?? el.center?.lat;
      const lon = el.lon ?? el.center?.lon;
      if (lat == null || lon == null) return null;
      return {
        id: `osm-${el.type}-${el.id}`,
        name,
        coordinates: [lat, lon],
        kind: tags.tourism ?? "hotel",
        osmId: el.id,
      } satisfies LodgingPlace;
    })
    .filter((p): p is LodgingPlace => p != null)
    // Skip named duplicates (the same hotel assigned to two attractions).
    .filter((p) => !excludeLower.has(p.name.toLowerCase()));

  if (candidates.length === 0) return null;

  candidates.sort(
    (a, b) =>
      haversineKm(coordinates, a.coordinates) -
      haversineKm(coordinates, b.coordinates),
  );

  return candidates[0] ?? null;
}

/**
 * Batch fetch the nearest lodging for multiple anchors. Returns one lodging
 * per anchor (or null). De-duplicates selected names across the batch so
 * each attraction gets a distinct (real) lodging name.
 */
export async function fetchLodgingPerStop(
  stops: ReadonlyArray<{ coordinates: [number, number] }>,
  options: {
    radiusMeters?: number;
    locale?: string;
    limit?: number;
    excludeNames?: ReadonlyArray<string>;
  } = {},
): Promise<(LodgingPlace | null)[]> {
  const usedNames = new Set(
    (options.excludeNames ?? []).map((name) => name.toLowerCase().trim()),
  );
  const results: (LodgingPlace | null)[] = [];

  for (const stop of stops) {
    const lodging = await fetchNearestLodging(stop.coordinates, {
      ...options,
      excludeNames: [...usedNames],
    });
    if (lodging) {
      usedNames.add(lodging.name.toLowerCase());
    }
    results.push(lodging);
  }

  return results;
}

// Re-exported for tests or debug.
export { pickEndpoint as _pickEndpoint };
