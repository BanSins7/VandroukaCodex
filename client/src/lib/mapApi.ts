import { getPublicApiBase } from "@/lib/backendUrl";

const NOMINATIM_API = "https://nominatim.openstreetmap.org";
const OSRM_BASE = "https://router.project-osrm.org";

const BELARUS_BOUNDS = { minLat: 51.2, maxLat: 56.2, minLon: 23.1, maxLon: 32.9 };

export function isCoordInBelarus(lat: number, lon: number): boolean {
  return (
    lat >= BELARUS_BOUNDS.minLat && lat <= BELARUS_BOUNDS.maxLat &&
    lon >= BELARUS_BOUNDS.minLon && lon <= BELARUS_BOUNDS.maxLon
  );
}

// Every single point of the route geometry must be within Belarus — zero tolerance.
function isRouteWithinBelarus(geometry: [number, number][]): boolean {
  if (geometry.length === 0) return true;
  return geometry.every(([lat, lon]) => isCoordInBelarus(lat, lon));
}

export type TransportMode = "driving" | "transit";

export type OsrmProfile = "driving" | "foot";

export type LegSegmentMode = "drive" | "bus" | "train" | "flight" | "walk" | "transit";

export interface Coordinates {
  lat: number;
  lon: number;
}

export interface GeocodingResult {
  lat: string;
  lon: string;
  display_name: string;
}

export interface RouteResult {
  id?: string;
  label?: string;
  color?: string;
  mode?: TransportMode;
  estimatedCost?: number;
  distance: number;
  duration: number;
  geometry: [number, number][];
  instructions?: RouteInstruction[];
  scheduleBased?: boolean;
  routeGeometryUnavailable?: boolean;
  fallback?: boolean;
  fallbackReason?: string;
}

export interface RouteAlternative extends RouteResult {
  id: string;
  label: string;
  color: string;
  mode: TransportMode;
  estimatedCost: number;
}

export interface RouteInstruction {
  type: "walk" | "transit" | "drive";
  segmentIndex?: number;
  mode?: string;
  line?: string;
  from?: string;
  to?: string;
  distance: number;
  duration: number;
  geometry: [number, number][];
}

interface OsrmRoute {
  distance: number;
  duration: number;
  geometry: {
    coordinates: [number, number][];
  };
}

export interface PublicTransportOption {
  id: string;
  transportType: "train" | "bus" | "flight" | "suburban" | "unknown";
  title: string;
  fromTitle: string;
  toTitle: string;
  departureTime: string | null;
  arrivalTime: string | null;
  durationMinutes: number;
  price: number | null;
  currency: "BYN";
  carrier: string | null;
  number: string | null;
  sourceUrl: string | null;
  canBookDirectly: false;
  actionLabel: "Open schedule";
}

export interface PublicTransportRouteResponse {
  source: "yandex-rasp";
  from: string;
  to: string;
  date: string;
  options: PublicTransportOption[];
  error?: string;
  message?: string;
}

const ROUTE_ALTERNATIVE_COLORS = ["#0ea5e9", "#f97316", "#16a34a"];

function toRouteAlternative(route: RouteResult, index: number, mode: TransportMode): RouteAlternative {
  const letter = String.fromCharCode(65 + index);
  return {
    ...route,
    id: `route-${letter.toLowerCase()}`,
    label: `Route ${letter}`,
    color: ROUTE_ALTERNATIVE_COLORS[index % ROUTE_ALTERNATIVE_COLORS.length],
    mode,
    estimatedCost: calculateTransportCost(route.distance),
  };
}

function haversineDistance(start: Coordinates, end: Coordinates): number {
  const toRad = (value: number) => (value * Math.PI) / 180;
  const lat1 = toRad(start.lat);
  const lat2 = toRad(end.lat);
  const dLat = toRad(end.lat - start.lat);
  const dLon = toRad(end.lon - start.lon);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) ** 2;

  return 6371000 * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

interface GeocodeCityOptions {
  allowOutsideBelarus?: boolean;
}

export async function geocodeCity(
  city: string,
  country: string = "Belarus",
  options: GeocodeCityOptions = {}
): Promise<Coordinates | null> {
  const query = country.trim() ? `${city}, ${country}` : city.trim();
  if (!query) return null;

  // Browser-side calls to public Nominatim are brittle in production (CORS,
  // rate limits, browser User-Agent handling). Use the BELTRIP backend proxy as
  // the canonical geocoder so English/Russian/Belarusian place names behave the same.
  try {
    const params = new URLSearchParams({ q: query });
    if (options.allowOutsideBelarus) params.set("allowOutsideBelarus", "1");
    const response = await fetch(`${getPublicApiBase()}/geocode?${params.toString()}`, {
      cache: "no-store",
    });
    if (response.ok) {
      const payload = await response.json() as {
        ok?: boolean;
        hit?: { lat?: number; lon?: number };
      };
      const lat = Number(payload.hit?.lat);
      const lon = Number(payload.hit?.lon);
      if (payload.ok && Number.isFinite(lat) && Number.isFinite(lon)) {
        if (options.allowOutsideBelarus || isCoordInBelarus(lat, lon)) return { lat, lon };
      }
    }
  } catch (error) {
    console.warn("[mapApi] backend geocoder unavailable, trying direct fallback:", error);
  }

  try {
    const response = await fetch(
      `${NOMINATIM_API}/search?q=${encodeURIComponent(query)}&format=json&limit=1`
    );
    if (!response.ok) throw new Error("Geocoding failed");
    const data: GeocodingResult[] = await response.json();
    if (data.length === 0) return null;
    const coord = { lat: parseFloat(data[0].lat), lon: parseFloat(data[0].lon) };
    if (!options.allowOutsideBelarus && !isCoordInBelarus(coord.lat, coord.lon)) {
      console.warn(`[mapApi] Geocoded "${city}" to coordinates outside Belarus, rejecting`);
      return null;
    }
    return coord;
  } catch (error) {
    console.error("Geocoding error:", error);
    return null;
  }
}

async function fetchWithTimeout(url: string, options: RequestInit = {}, timeoutMs = 12000): Promise<Response> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);

  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timeout);
  }
}

const osrmRouteCache = new Map<string, RouteResult>();
const legSegmentRouteCache = new Map<string, RouteResult>();

function osrmRouteCacheKey(profile: OsrmProfile, start: Coordinates, end: Coordinates): string {
  return `${profile}:${start.lat.toFixed(5)},${start.lon.toFixed(5)}->${end.lat.toFixed(5)},${end.lon.toFixed(5)}`;
}

function legSegmentRouteCacheKey(mode: LegSegmentMode, start: Coordinates, end: Coordinates): string {
  return `${mode}:${start.lat.toFixed(5)},${start.lon.toFixed(5)}->${end.lat.toFixed(5)},${end.lon.toFixed(5)}`;
}

export function getCachedOsrmRoute(
  profile: OsrmProfile,
  start: Coordinates,
  end: Coordinates
): RouteResult | null {
  return osrmRouteCache.get(osrmRouteCacheKey(profile, start, end)) ?? null;
}

export function getCachedDrivingRoute(start: Coordinates, end: Coordinates): RouteResult | null {
  return getCachedOsrmRoute("driving", start, end);
}

export function getCachedLegSegmentRoute(
  mode: LegSegmentMode,
  start: Coordinates,
  end: Coordinates
): RouteResult | null {
  return legSegmentRouteCache.get(legSegmentRouteCacheKey(mode, start, end)) ?? null;
}

function cacheLegSegmentRoute(
  mode: LegSegmentMode,
  start: Coordinates,
  end: Coordinates,
  route: RouteResult
): void {
  legSegmentRouteCache.set(legSegmentRouteCacheKey(mode, start, end), route);
  if (mode === "drive" || mode === "bus") {
    osrmRouteCache.set(osrmRouteCacheKey("driving", start, end), route);
  } else if (mode === "walk") {
    osrmRouteCache.set(osrmRouteCacheKey("foot", start, end), route);
  }
}

function buildStraightLineRoute(start: Coordinates, end: Coordinates): RouteResult {
  const distance = haversineDistance(start, end);
  const geometry: [number, number][] = [
    [start.lat, start.lon],
    [end.lat, end.lon],
  ];
  return { distance, duration: 0, geometry };
}

export function isLegSegmentGeometryResolved(mode: LegSegmentMode, geometry: [number, number][]): boolean {
  if (mode === "flight") return geometry.length >= 2;
  if (mode === "bus" || mode === "train" || mode === "transit") return geometry.length >= 3;
  return geometry.length >= 3;
}

async function calculateOsrmRouteAlternatives(
  start: Coordinates,
  end: Coordinates,
  profile: OsrmProfile,
  fallback = false,
  fallbackReason?: RouteResult["fallbackReason"]
): Promise<RouteResult[]> {
  const cacheKey = osrmRouteCacheKey(profile, start, end);
  const cached = osrmRouteCache.get(cacheKey);
  if (cached && !fallback) {
    return [cached];
  }

  const instructionType = profile === "foot" ? ("walk" as const) : ("drive" as const);

  try {
    const response = await fetchWithTimeout(
      `${OSRM_BASE}/route/v1/${profile}/${start.lon},${start.lat};${end.lon},${end.lat}?overview=full&geometries=geojson&alternatives=true&steps=false`,
      {},
      10000
    );
    if (!response.ok) throw new Error("Routing failed");
    const data = await response.json();
    if (!data.routes || data.routes.length === 0) return [];
    return (data.routes as OsrmRoute[]).slice(0, 3).flatMap((route) => {
      const geometry: [number, number][] = route.geometry.coordinates.map((coord: [number, number]) => [coord[1], coord[0]]);
      if (isCoordInBelarus(start.lat, start.lon) && isCoordInBelarus(end.lat, end.lon) && !isRouteWithinBelarus(geometry)) {
        console.warn(`[mapApi] ${profile} route goes outside Belarus bounds, rejecting`);
        return [];
      }
      const result: RouteResult = {
        distance: route.distance,
        duration: route.duration,
        geometry,
        instructions: fallback
          ? [
              {
                type: instructionType,
                distance: route.distance,
                duration: route.duration,
                geometry,
              },
            ]
          : undefined,
        fallback,
        fallbackReason,
      };
      if (!fallback) {
        osrmRouteCache.set(cacheKey, result);
      }
      return [result];
    });
  } catch (error) {
    console.error(`${profile} routing error:`, error);
    return [];
  }
}

async function calculateDrivingRouteAlternatives(
  start: Coordinates,
  end: Coordinates,
  fallback = false,
  fallbackReason?: RouteResult["fallbackReason"]
): Promise<RouteResult[]> {
  return calculateOsrmRouteAlternatives(start, end, "driving", fallback, fallbackReason);
}

async function calculateDrivingMultiRouteAlternatives(points: Coordinates[]): Promise<RouteResult[]> {
  try {
    const coordinates = points.map((point) => `${point.lon},${point.lat}`).join(";");
    const response = await fetchWithTimeout(
      `${OSRM_BASE}/route/v1/driving/${coordinates}?overview=full&geometries=geojson&alternatives=true&steps=false`,
      {},
      12000
    );
    if (!response.ok) throw new Error("Multi routing failed");
    const data = await response.json();
    if (!data.routes || data.routes.length === 0) return [];
    return (data.routes as OsrmRoute[]).slice(0, 3).flatMap((route) => {
      const geometry: [number, number][] = route.geometry.coordinates.map((coord: [number, number]) => [coord[1], coord[0]]);
      if (points.every((p) => isCoordInBelarus(p.lat, p.lon)) && !isRouteWithinBelarus(geometry)) {
        console.warn("[mapApi] Multi-route goes outside Belarus bounds, rejecting");
        return [];
      }
      return [{
        distance: route.distance,
        duration: route.duration,
        geometry,
        instructions: [
          {
            type: "drive" as const,
            distance: route.distance,
            duration: route.duration,
            geometry,
          },
        ],
      }];
    });
  } catch (error) {
    console.error("Multi routing error:", error);
    return [];
  }
}

export async function calculateRoute(
  start: Coordinates,
  end: Coordinates,
  mode: TransportMode = "driving"
): Promise<RouteResult | null> {
  const routes = await calculateRouteAlternatives(start, end, mode);
  return routes[0] ?? null;
}

export async function calculateRouteAlternatives(
  start: Coordinates,
  end: Coordinates,
  mode: TransportMode = "driving"
): Promise<RouteAlternative[]> {
  if (mode === "transit") {
    return [];
  }

  const routes = await calculateDrivingRouteAlternatives(start, end);
  return routes.map((route, index) => toRouteAlternative(route, index, mode));
}

export async function calculateMultiRoute(
  points: Coordinates[],
  mode: TransportMode = "driving"
): Promise<RouteResult | null> {
  const routes = await calculateMultiRouteAlternatives(points, mode);
  return routes[0] ?? null;
}

export async function calculateMultiRouteAlternatives(
  points: Coordinates[],
  mode: TransportMode = "driving"
): Promise<RouteAlternative[]> {
  if (points.length < 2) return [];

  if (mode === "driving") {
    const routes = await calculateDrivingMultiRouteAlternatives(points);
    return routes.map((route, index) => toRouteAlternative(route, index, mode));
  }

  return [];
}

export async function fetchPublicTransportRoute(options: {
  from: string;
  to: string;
  date?: string;
  lang?: string;
  transportTypes?: string;
}): Promise<PublicTransportRouteResponse> {
  const url = new URL(`${getPublicApiBase()}/transport/yandex/route`, window.location.origin);
  url.searchParams.set("from", options.from);
  url.searchParams.set("to", options.to);
  if (options.date) url.searchParams.set("date", options.date);
  if (options.lang) url.searchParams.set("lang", options.lang);
  if (options.transportTypes) url.searchParams.set("transportTypes", options.transportTypes);

  const response = await fetchWithTimeout(url.toString(), {}, 12000);
  const data = (await response.json()) as PublicTransportRouteResponse;
  if (!response.ok) {
    return {
      source: "yandex-rasp",
      from: options.from,
      to: options.to,
      date: options.date ?? new Date().toISOString().slice(0, 10),
      options: [],
      error: data.error ?? "YANDEX_RASP_UPSTREAM_ERROR",
      message: data.message,
    };
  }
  return data;
}

export function calculateTransportCost(distanceMeters: number): number {
  const distanceKm = distanceMeters / 1000;
  const costPerKm = 0.5;
  return Math.round(distanceKm * costPerKm);
}

export function formatDistance(meters: number): string {
  if (meters < 1000) {
    return `${Math.round(meters)} m`;
  }
  return `${(meters / 1000).toFixed(1)} km`;
}

export function formatDuration(seconds: number): string {
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);

  if (hours > 0) {
    return `${hours} h ${minutes} min`;
  }
  return `${minutes} min`;
}

async function calculateWalkingRoute(start: Coordinates, end: Coordinates): Promise<RouteResult | null> {
  const routes = await calculateOsrmRouteAlternatives(start, end, "foot");
  return routes[0] ?? null;
}

export async function calculateLegSegmentRoute(
  start: Coordinates,
  end: Coordinates,
  mode: LegSegmentMode
): Promise<RouteResult | null> {
  const cached = getCachedLegSegmentRoute(mode, start, end);
  if (cached) return cached;

  const directDistance = haversineDistance(start, end);
  if (directDistance < 75) {
    const route: RouteResult = {
      distance: directDistance,
      duration: 0,
      geometry: [
        [start.lat, start.lon],
        [(start.lat + end.lat) / 2, (start.lon + end.lon) / 2],
        [end.lat, end.lon],
      ],
    };
    cacheLegSegmentRoute(mode, start, end, route);
    return route;
  }

  if (mode === "flight") {
    const route = buildStraightLineRoute(start, end);
    cacheLegSegmentRoute(mode, start, end, route);
    return route;
  }

  let route: RouteResult | null = null;

  if (mode === "walk") {
    route = await calculateWalkingRoute(start, end);
  } else if (mode === "bus" || mode === "transit") {
    // Public transit geometry is not exposed by the local router. A road-aligned
    // line is a safer visual approximation than a broken or straight route.
    route = (await calculateDrivingRouteAlternatives(start, end))[0] ?? null;
  } else if (mode === "train") {
    // Keep train as a semantic connector until a rail-aware geometry source exists.
    route = null;
  } else {
    route = (await calculateDrivingRouteAlternatives(start, end))[0] ?? null;
  }

  if (route && isLegSegmentGeometryResolved(mode, route.geometry)) {
    cacheLegSegmentRoute(mode, start, end, route);
    return route;
  }

  return null;
}
