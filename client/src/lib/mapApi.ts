const OSRM_DRIVING = "https://router.project-osrm.org";

const BELARUS_BOUNDS = { minLat: 51.2, maxLat: 56.3, minLon: 23.1, maxLon: 32.9 };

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
  fallback?: boolean;
  fallbackReason?: "otp-missing" | "otp-unavailable" | "transit-unavailable";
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

type TransitRoutingFailureReason =
  | "otp-missing"
  | "otp-unavailable"
  | "transit-unavailable"
  | "walking-better-than-transit";

type TransitRoutingAlternativesResult =
  | { routes: RouteResult[]; failureReason?: never }
  | { routes: []; failureReason: TransitRoutingFailureReason };

function toFallbackReason(
  reason: TransitRoutingFailureReason
): RouteResult["fallbackReason"] {
  return reason === "walking-better-than-transit"
    ? "transit-unavailable"
    : reason;
}

interface OsrmRoute {
  distance: number;
  duration: number;
  geometry: {
    coordinates: [number, number][];
  };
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

export function checkTransitEligibility(points: Coordinates[]): boolean {
  for (let idx = 0; idx < points.length - 1; idx += 1) {
    const start = points[idx];
    const end = points[idx + 1];
    if (haversineDistance(start, end) > 25_000) return false;
  }
  return true;
}

function calculateWalkingConnectorRoute(start: Coordinates, end: Coordinates): RouteResult {
  const distance = haversineDistance(start, end);
  const duration = Math.round(distance / 1.25);

  return {
    distance,
    duration,
    geometry: [
      [start.lat, start.lon],
      [end.lat, end.lon],
    ],
    instructions: [
      {
        type: "walk",
        distance,
        duration,
        geometry: [
          [start.lat, start.lon],
          [end.lat, end.lon],
        ],
      },
    ],
  };
}

export async function geocodeCity(city: string, country: string = "Belarus"): Promise<Coordinates | null> {
  if (!city.trim()) return null;

  try {
    const query = encodeURIComponent(`${city}, ${country}`);
    const response = await fetch(`/api/geocode?q=${query}`);
    if (!response.ok) throw new Error("Geocoding failed");
    const data = (await response.json()) as { hit?: GeocodingResult | null };
    if (!data.hit) return null;
    const coord = { lat: parseFloat(data.hit.lat), lon: parseFloat(data.hit.lon) };
    if (!isCoordInBelarus(coord.lat, coord.lon)) {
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

async function calculateDrivingRoute(
  start: Coordinates,
  end: Coordinates,
  fallback = false,
  fallbackReason?: RouteResult["fallbackReason"]
): Promise<RouteResult | null> {
  const routes = await calculateDrivingRouteAlternatives(start, end, fallback, fallbackReason);
  return routes[0] ?? null;
}

async function calculateDrivingRouteAlternatives(
  start: Coordinates,
  end: Coordinates,
  fallback = false,
  fallbackReason?: RouteResult["fallbackReason"]
): Promise<RouteResult[]> {
  if (!isCoordInBelarus(start.lat, start.lon) || !isCoordInBelarus(end.lat, end.lon)) {
    console.warn("[mapApi] Driving route waypoint outside Belarus, rejecting");
    return [];
  }
  try {
    const response = await fetchWithTimeout(
      `${OSRM_DRIVING}/route/v1/driving/${start.lon},${start.lat};${end.lon},${end.lat}?overview=full&geometries=geojson&alternatives=true&steps=false`,
      {},
      10000
    );
    if (!response.ok) throw new Error("Routing failed");
    const data = await response.json();
    if (!data.routes || data.routes.length === 0) return [];
    return (data.routes as OsrmRoute[]).slice(0, 3).flatMap((route) => {
      const geometry: [number, number][] = route.geometry.coordinates.map((coord: [number, number]) => [coord[1], coord[0]]);
      if (!isRouteWithinBelarus(geometry)) {
        console.warn("[mapApi] Route goes outside Belarus bounds, rejecting");
        return [];
      }
      return [{
        distance: route.distance,
        duration: route.duration,
        geometry,
        instructions: fallback
          ? [
              {
                type: "drive" as const,
                distance: route.distance,
                duration: route.duration,
                geometry,
              },
            ]
          : undefined,
        fallback,
        fallbackReason,
      }];
    });
  } catch (error) {
    console.error("Routing error:", error);
    return [];
  }
}

async function calculateDrivingMultiRouteAlternatives(points: Coordinates[]): Promise<RouteResult[]> {
  if (!points.every((p) => isCoordInBelarus(p.lat, p.lon))) {
    console.warn("[mapApi] Multi-route has waypoint(s) outside Belarus, rejecting");
    return [];
  }
  try {
    const coordinates = points.map((point) => `${point.lon},${point.lat}`).join(";");
    const response = await fetchWithTimeout(
      `${OSRM_DRIVING}/route/v1/driving/${coordinates}?overview=full&geometries=geojson&alternatives=true&steps=false`,
      {},
      12000
    );
    if (!response.ok) throw new Error("Multi routing failed");
    const data = await response.json();
    if (!data.routes || data.routes.length === 0) return [];
    return (data.routes as OsrmRoute[]).slice(0, 3).flatMap((route) => {
      const geometry: [number, number][] = route.geometry.coordinates.map((coord: [number, number]) => [coord[1], coord[0]]);
      if (!isRouteWithinBelarus(geometry)) {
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

async function calculateTransitGraphQlRouteAlternatives(
  start: Coordinates,
  end: Coordinates
): Promise<TransitRoutingAlternativesResult> {
  try {
    const response = await fetchWithTimeout(
      "/api/routing/transit",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ start, end, dateTime: new Date().toISOString() }),
      },
      25_000
    );

    if (!response.ok) return { routes: [], failureReason: "otp-unavailable" };

    const data = (await response.json()) as {
      routes?: RouteResult[];
      failureReason?: TransitRoutingFailureReason;
    };
    return data.routes?.length
      ? { routes: data.routes }
      : { routes: [], failureReason: data.failureReason ?? "transit-unavailable" };
  } catch (error) {
    console.warn("Transit routing gateway unavailable:", error);
    return { routes: [], failureReason: "otp-unavailable" };
  }
}

async function calculateTransitRouteAlternatives(
  start: Coordinates,
  end: Coordinates
): Promise<TransitRoutingAlternativesResult> {
  return calculateTransitGraphQlRouteAlternatives(start, end);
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
    const transitResult = await calculateTransitRouteAlternatives(start, end);
    if (transitResult.routes.length > 0) {
      return transitResult.routes.map((route, index) => toRouteAlternative(route, index, mode));
    }
    const failureReason = "failureReason" in transitResult ? transitResult.failureReason : "transit-unavailable";
    if (failureReason === "walking-better-than-transit" && haversineDistance(start, end) <= 900) {
      return [toRouteAlternative(calculateWalkingConnectorRoute(start, end), 0, mode)];
    }

    const fallbackRoute = await calculateDrivingRoute(
      start,
      end,
      true,
      toFallbackReason(failureReason)
    );
    return fallbackRoute ? [toRouteAlternative(fallbackRoute, 0, "driving")] : [];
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

  const segmentAlternatives: RouteResult[][] = [];
  for (let idx = 0; idx < points.length - 1; idx += 1) {
    const start = points[idx];
    const end = points[idx + 1];
    const transitResult = await calculateTransitRouteAlternatives(start, end);

    if (transitResult.routes.length > 0) {
      segmentAlternatives.push(
        transitResult.routes.map((route) => ({
          ...route,
          instructions: route.instructions?.map((instruction) => ({ ...instruction, segmentIndex: idx })),
        }))
      );
      continue;
    }

    const failureReason = "failureReason" in transitResult ? transitResult.failureReason : "transit-unavailable";
    if (haversineDistance(start, end) <= 900) {
      const route = calculateWalkingConnectorRoute(start, end);
      segmentAlternatives.push([{
        ...route,
        instructions: route.instructions?.map((instruction) => ({ ...instruction, segmentIndex: idx })),
      }]);
      continue;
    }

    const fallbackRoute = await calculateDrivingRoute(
      start,
      end,
      true,
      toFallbackReason(failureReason)
    );
    if (!fallbackRoute) return [];
    segmentAlternatives.push([{
      ...fallbackRoute,
      instructions: fallbackRoute.instructions?.map((instruction) => ({ ...instruction, segmentIndex: idx })),
    }]);
  }

  if (segmentAlternatives.length === points.length - 1) {
    const count = Math.min(3, ...segmentAlternatives.map((segment) => segment.length));
    return Array.from({ length: count }, (_, index) => {
      const segments = segmentAlternatives.map((alternatives) => alternatives[index] ?? alternatives[0]);
      return toRouteAlternative({
      distance: segments.reduce((sum, segment) => sum + (segment?.distance ?? 0), 0),
      duration: segments.reduce((sum, segment) => sum + (segment?.duration ?? 0), 0),
      geometry: segments.flatMap((segment, idx) =>
        idx === 0 ? segment?.geometry ?? [] : segment?.geometry.slice(1) ?? []
      ),
      instructions: segments.flatMap((segment) => segment?.instructions ?? []),
      fallback: segments.some((segment) => segment?.fallback),
      fallbackReason: segments.find((segment) => segment?.fallbackReason)?.fallbackReason,
      }, index, segments.some((segment) => segment?.fallback) ? "driving" : mode);
    });
  }

  return [];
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
