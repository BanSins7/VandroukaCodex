const NOMINATIM_API = "https://nominatim.openstreetmap.org";
const OSRM_BASE = "https://router.project-osrm.org";
const OTP_API = process.env.NEXT_PUBLIC_OTP_URL?.replace(/\/$/, "");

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

export type LegSegmentMode = "drive" | "bus" | "train" | "flight" | "walk";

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
  fallbackReason?: "otp-missing" | "transit-unavailable";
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
  | "transit-unavailable"
  | "walking-better-than-transit";

type TransitRoutingAlternativesResult =
  | { routes: RouteResult[]; failureReason?: never }
  | { routes: []; failureReason: TransitRoutingFailureReason };

interface OtpGraphQlLeg {
  distance?: number;
  duration?: number;
  mode?: string;
  fromPlace?: {
    name?: string | null;
    quay?: {
      name?: string | null;
    } | null;
  } | null;
  toPlace?: {
    name?: string | null;
    quay?: {
      name?: string | null;
    } | null;
  } | null;
  line?: {
    publicCode?: string | null;
    name?: string | null;
    transportMode?: string | null;
  } | null;
  pointsOnLink?: {
    points?: string;
  } | null;
}

interface OtpGraphQlTripPattern {
  duration?: number;
  distance?: number;
  legs?: OtpGraphQlLeg[];
}

interface OtpGraphQlRoutingError {
  code?: string;
  description?: string;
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

function decodePolyline(encoded: string): [number, number][] {
  let index = 0;
  let lat = 0;
  let lng = 0;
  const coordinates: [number, number][] = [];

  while (index < encoded.length) {
    let shift = 0;
    let result = 0;
    let byte: number;

    do {
      byte = encoded.charCodeAt(index++) - 63;
      result |= (byte & 0x1f) << shift;
      shift += 5;
    } while (byte >= 0x20);
    lat += result & 1 ? ~(result >> 1) : result >> 1;

    shift = 0;
    result = 0;
    do {
      byte = encoded.charCodeAt(index++) - 63;
      result |= (byte & 0x1f) << shift;
      shift += 5;
    } while (byte >= 0x20);
    lng += result & 1 ? ~(result >> 1) : result >> 1;

    coordinates.push([lat / 1e5, lng / 1e5]);
  }

  return coordinates;
}

function mergeLegGeometry(legs: Array<{ points?: string | null }>): [number, number][] {
  return legs.flatMap((leg, idx) => {
    const decoded = leg.points ? decodePolyline(leg.points) : [];
    return idx === 0 ? decoded : decoded.slice(1);
  });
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

function placeName(place?: OtpGraphQlLeg["fromPlace"]): string | undefined {
  return place?.quay?.name ?? place?.name ?? undefined;
}

function buildTransitInstructions(legs: OtpGraphQlLeg[]): RouteInstruction[] {
  return legs.map((leg) => {
    const line = leg.line?.publicCode ?? leg.line?.name ?? undefined;
    const mode = leg.line?.transportMode ?? leg.mode;
    const isTransitLeg = Boolean(leg.line) || (mode != null && mode.toLowerCase() !== "foot");
    const geometry = leg.pointsOnLink?.points ? decodePolyline(leg.pointsOnLink.points) : [];

    return {
      type: isTransitLeg ? "transit" : "walk",
      mode,
      line,
      from: placeName(leg.fromPlace),
      to: placeName(leg.toPlace),
      distance: leg.distance ?? 0,
      duration: leg.duration ?? 0,
      geometry,
    };
  });
}

export async function geocodeCity(city: string, country: string = "Belarus"): Promise<Coordinates | null> {
  try {
    const response = await fetch(
      `${NOMINATIM_API}/search?q=${encodeURIComponent(city)},${encodeURIComponent(country)}&format=json&limit=1`,
      { headers: { "User-Agent": "Vandrouka Travel App" } }
    );
    if (!response.ok) throw new Error("Geocoding failed");
    const data: GeocodingResult[] = await response.json();
    if (data.length === 0) return null;
    const coord = { lat: parseFloat(data[0].lat), lon: parseFloat(data[0].lon) };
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

const osrmRouteCache = new Map<string, RouteResult>();
const legSegmentRouteCache = new Map<string, RouteResult>();
const ROUTE_CACHE_MAX = 500;

function setBoundedCache<K, V>(cache: Map<K, V>, key: K, value: V) {
  if (cache.has(key)) cache.delete(key);
  cache.set(key, value);
  while (cache.size > ROUTE_CACHE_MAX) {
    const oldest = cache.keys().next().value;
    if (oldest === undefined) break;
    cache.delete(oldest);
  }
}

function osrmRouteCacheKey(profile: OsrmProfile, start: Coordinates, end: Coordinates): string {
  return `${profile}:${start.lat.toFixed(5)},${start.lon.toFixed(5)}->${end.lat.toFixed(5)},${end.lon.toFixed(5)}`;
}

function drivingRouteCacheKey(start: Coordinates, end: Coordinates): string {
  return osrmRouteCacheKey("driving", start, end);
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
  setBoundedCache(legSegmentRouteCache, legSegmentRouteCacheKey(mode, start, end), route);
  if (mode === "drive" || mode === "bus") {
    setBoundedCache(osrmRouteCache, osrmRouteCacheKey("driving", start, end), route);
  } else if (mode === "walk") {
    setBoundedCache(osrmRouteCache, osrmRouteCacheKey("foot", start, end), route);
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
  return geometry.length >= 3;
}

async function calculateOsrmRouteAlternatives(
  start: Coordinates,
  end: Coordinates,
  profile: OsrmProfile,
  fallback = false,
  fallbackReason?: RouteResult["fallbackReason"]
): Promise<RouteResult[]> {
  if (!isCoordInBelarus(start.lat, start.lon) || !isCoordInBelarus(end.lat, end.lon)) {
    console.warn(`[mapApi] ${profile} route waypoint outside Belarus, rejecting`);
    return [];
  }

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
      if (!isRouteWithinBelarus(geometry)) {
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
        setBoundedCache(osrmRouteCache, cacheKey, result);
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
  if (!points.every((p) => isCoordInBelarus(p.lat, p.lon))) {
    console.warn("[mapApi] Multi-route has waypoint(s) outside Belarus, rejecting");
    return [];
  }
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
  if (!OTP_API) return { routes: [], failureReason: "otp-missing" };

  try {
    const query = `
      query PlanTransit($from: Location!, $to: Location!, $dateTime: DateTime!) {
        trip(
          from: $from
          to: $to
          dateTime: $dateTime
          numTripPatterns: 3
          walkReluctance: 8.0
          maxDirectDurationForMode: [{ streetMode: foot, duration: "PT1M" }]
          modes: {
            accessMode: foot
            egressMode: foot
            transportModes: [
              { transportMode: bus }
              { transportMode: tram }
              { transportMode: trolleybus }
              { transportMode: metro }
              { transportMode: rail }
            ]
          }
        ) {
          routingErrors {
            code
            description
          }
          tripPatterns {
            duration
            distance
            legs {
              distance
              duration
              mode
              fromPlace {
                name
                quay {
                  name
                }
              }
              toPlace {
                name
                quay {
                  name
                }
              }
              line {
                publicCode
                name
                transportMode
              }
              pointsOnLink {
                points
              }
            }
          }
        }
      }
    `;

    const response = await fetchWithTimeout(
      `${OTP_API}/otp/transmodel/v3`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          query,
          variables: {
            from: { coordinates: { latitude: start.lat, longitude: start.lon } },
            to: { coordinates: { latitude: end.lat, longitude: end.lon } },
            dateTime: new Date().toISOString(),
          },
        }),
      },
      45000
    );

    if (!response.ok) return { routes: [], failureReason: "transit-unavailable" };

    const data = await response.json();
    if (data?.errors?.length) return { routes: [], failureReason: "transit-unavailable" };

    const tripPatterns: OtpGraphQlTripPattern[] = data?.data?.trip?.tripPatterns ?? [];
    if (!tripPatterns.some((tripPattern) => tripPattern?.legs?.length)) {
      const routingErrors: OtpGraphQlRoutingError[] = data?.data?.trip?.routingErrors ?? [];
      const hasWalkingBetterError = routingErrors.some((error) => error.code === "walkingBetterThanTransit");

      return {
        routes: [],
        failureReason: hasWalkingBetterError ? "walking-better-than-transit" : "transit-unavailable",
      };
    }

    const routes = tripPatterns.slice(0, 3).flatMap((tripPattern) => {
      if (!tripPattern?.legs?.length) return [];
      const geometry = mergeLegGeometry(tripPattern.legs.map((leg) => ({ points: leg.pointsOnLink?.points })));
      if (geometry.length < 2) return [];
      if (!isRouteWithinBelarus(geometry)) {
        console.warn("[mapApi] Transit GraphQL route goes outside Belarus, rejecting");
        return [];
      }
      return [{
        distance: tripPattern.distance ?? tripPattern.legs.reduce((sum, leg) => sum + (leg.distance ?? 0), 0),
        duration: tripPattern.duration ?? 0,
        geometry,
        instructions: buildTransitInstructions(tripPattern.legs),
      }];
    });

    return routes.length > 0
      ? { routes }
      : { routes: [], failureReason: "transit-unavailable" };
  } catch (error) {
    console.warn("Transit GraphQL routing unavailable:", error);
    return { routes: [], failureReason: "transit-unavailable" };
  }
}

async function calculateTransitRestRouteAlternatives(
  start: Coordinates,
  end: Coordinates
): Promise<TransitRoutingAlternativesResult> {
  if (!OTP_API) return { routes: [], failureReason: "otp-missing" };

  try {
    const url = new URL(`${OTP_API}/otp/routers/default/plan`);
    url.searchParams.set("fromPlace", `${start.lat},${start.lon}`);
    url.searchParams.set("toPlace", `${end.lat},${end.lon}`);
    url.searchParams.set("mode", "TRANSIT,WALK");
    url.searchParams.set("numItineraries", "3");
    url.searchParams.set("arriveBy", "false");
    url.searchParams.set("showIntermediateStops", "false");

    const response = await fetchWithTimeout(url.toString());
    if (!response.ok) return { routes: [], failureReason: "transit-unavailable" };

    const data = await response.json();
    const itineraries = data?.plan?.itineraries ?? [];
    if (!itineraries.some((itinerary: { legs?: unknown[] }) => itinerary?.legs?.length)) {
      return { routes: [], failureReason: "transit-unavailable" };
    }

    const routes = itineraries.slice(0, 3).flatMap((itinerary: { duration?: number; legs?: Array<{
      mode?: string;
      route?: string;
      routeShortName?: string;
      from?: { name?: string };
      to?: { name?: string };
      distance?: number;
      duration?: number;
      legGeometry?: { points?: string };
    }> }) => {
      if (!itinerary?.legs?.length) return [];
      const geometry = mergeLegGeometry(
        itinerary.legs.map((leg) => ({ points: leg.legGeometry?.points }))
      );
      if (geometry.length < 2) return [];
      if (!isRouteWithinBelarus(geometry)) {
        console.warn("[mapApi] Transit REST route goes outside Belarus, rejecting");
        return [];
      }

      return [{
        distance: itinerary.legs.reduce((sum: number, leg: { distance?: number }) => sum + (leg.distance ?? 0), 0),
        duration: itinerary.duration ?? 0,
        geometry,
        instructions: itinerary.legs.map(
          (leg: {
            mode?: string;
            route?: string;
            routeShortName?: string;
            from?: { name?: string };
            to?: { name?: string };
            distance?: number;
            duration?: number;
            legGeometry?: { points?: string };
          }) => ({
            type: leg.mode === "WALK" ? "walk" : "transit",
            mode: leg.mode,
            line: leg.routeShortName ?? leg.route,
            from: leg.from?.name,
            to: leg.to?.name,
            distance: leg.distance ?? 0,
            duration: leg.duration ?? 0,
            geometry: leg.legGeometry?.points ? decodePolyline(leg.legGeometry.points) : [],
          })
        ),
      }];
    });

    return routes.length > 0
      ? { routes }
      : { routes: [], failureReason: "transit-unavailable" };
  } catch (error) {
    console.warn("Transit REST routing unavailable:", error);
    return { routes: [], failureReason: "transit-unavailable" };
  }
}

async function calculateTransitRouteAlternatives(
  start: Coordinates,
  end: Coordinates
): Promise<TransitRoutingAlternativesResult> {
  const graphQlResult = await calculateTransitGraphQlRouteAlternatives(start, end);
  if (graphQlResult.routes.length > 0) return graphQlResult;
  if ("failureReason" in graphQlResult && graphQlResult.failureReason === "walking-better-than-transit") {
    return graphQlResult;
  }

  return calculateTransitRestRouteAlternatives(start, end);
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
      failureReason === "otp-missing" ? "otp-missing" : "transit-unavailable"
    );
    return fallbackRoute ? [toRouteAlternative(fallbackRoute, 0, mode)] : [];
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
      failureReason === "otp-missing" ? "otp-missing" : "transit-unavailable"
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
      }, index, mode);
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

  if (mode === "flight") {
    const route = buildStraightLineRoute(start, end);
    cacheLegSegmentRoute(mode, start, end, route);
    return route;
  }

  let route: RouteResult | null = null;

  if (mode === "walk") {
    route = await calculateWalkingRoute(start, end);
  } else if (mode === "train") {
    route = await calculateRoute(start, end, "transit");
    if (!route || route.geometry.length < 3) {
      route = (await calculateDrivingRouteAlternatives(start, end))[0] ?? null;
    }
  } else {
    route = (await calculateDrivingRouteAlternatives(start, end))[0] ?? null;
  }

  if (route && isLegSegmentGeometryResolved(mode, route.geometry)) {
    cacheLegSegmentRoute(mode, start, end, route);
    return route;
  }

  return null;
}
