import type { Coordinates } from "@/lib/mapApi";
import type { RouteLeg, RouteLegMode, RouteStop } from "@/types/tripRoute";
import { haversineKm } from "@/lib/routeGeo";
import { estimateTransportMetrics } from "@/lib/transportEstimator";

export const ORIGIN_STOP_ID = "__trip_origin__";

export const PLACEHOLDER_LEG_DURATION = "45 мин";
export const PLACEHOLDER_LEG_DISTANCE = "50 км";

const MINSK_LAT = 53.9006;
const MINSK_LNG = 27.559;

export function isPlaceholderLegMetrics(leg: RouteLeg): boolean {
  return leg.duration === PLACEHOLDER_LEG_DURATION && leg.distance === PLACEHOLDER_LEG_DISTANCE;
}

export function formatRouteDistance(meters: number, locale: string): string {
  if (meters < 1000) {
    const rounded = Math.round(meters);
    return locale.startsWith("ru") ? `${rounded} м` : `${rounded} m`;
  }
  const km = Math.round(meters / 1000);
  return locale.startsWith("ru") ? `${km} км` : `${km} km`;
}

export function formatRouteDuration(seconds: number, locale: string): string {
  const totalMinutes = Math.max(1, Math.round(seconds / 60));
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  if (hours > 0) {
    if (minutes === 0) return locale.startsWith("ru") ? `${hours} ч` : `${hours} h`;
    return locale.startsWith("ru")
      ? `${hours} ч ${minutes} мин`
      : `${hours} h ${minutes} min`;
  }
  return locale.startsWith("ru") ? `${minutes} мин` : `${minutes} min`;
}

export async function computeLegMetrics(
  from: Coordinates,
  to: Coordinates,
  mode: RouteLegMode,
  locale: string
): Promise<{ duration: string; distance: string; via?: string; source: string; estimated: true } | null> {
  // ETA is intentionally timetable/API independent. External routing may still be
  // used by the map for geometry, but it never determines the number shown to the user.
  const estimate = estimateTransportMetrics(from, to, mode);
  if (!estimate) return null;
  return {
    duration: `≈${formatRouteDuration(estimate.durationMinutes * 60, locale)}`,
    distance: `≈${formatRouteDistance(estimate.distanceKm * 1000, locale)}`,
    via: estimate.via,
    source: estimate.source,
    estimated: true,
  };
}

export async function enrichRouteLegsWithRouting(
  stops: RouteStop[],
  legs: RouteLeg[],
  locale: string
): Promise<RouteLeg[]> {
  const stopById = new Map(stops.map((stop) => [stop.id, stop]));
  const enriched = await Promise.all(
    legs.map(async (leg) => {
      const from = stopById.get(leg.fromStopId);
      const to = stopById.get(leg.toStopId);
      if (!from || !to) return leg;

      const directKm = haversineKm(
        from.coordinates[0],
        from.coordinates[1],
        to.coordinates[0],
        to.coordinates[1]
      );
      const effectiveMode: RouteLegMode =
        from.type !== "free-day" &&
        to.type !== "free-day" &&
        Number.isFinite(directKm) &&
        directKm > 0 &&
        directKm <= 2
          ? "walk"
          : leg.mode;
      const metrics = await computeLegMetrics(
        { lat: from.coordinates[0], lon: from.coordinates[1] },
        { lat: to.coordinates[0], lon: to.coordinates[1] },
        effectiveMode,
        locale
      );
      if (!metrics) return { ...leg, mode: effectiveMode };

      return { ...leg, mode: effectiveMode, duration: metrics.duration, distance: metrics.distance, via: metrics.via };
    })
  );
  return enriched;
}

export function resolveDepartureCoordinates(
  departure?: { lat?: number; lng?: number } | null
): [number, number] {
  return [departure?.lat ?? MINSK_LAT, departure?.lng ?? MINSK_LNG];
}

export function preferredTransportToLegMode(preferred?: string | null): RouteLegMode {
  switch (preferred) {
    case "train":
      return "train";
    case "bus":
      return "bus";
    case "mixed":
      return "transit";
    default:
      return "drive";
  }
}

export function buildOriginStop(
  departure: { label: string; city?: string; lat?: number; lng?: number },
  title: string
): RouteStop {
  const [lat, lng] = resolveDepartureCoordinates(departure);
  return {
    id: ORIGIN_STOP_ID,
    type: "start",
    day: 0,
    time: "",
    name: title,
    description: departure.label,
    coordinates: [lat, lng],
    tags: [],
    showStart: false,
  };
}

export interface OriginLegSegment {
  mode: RouteLegMode;
  duration: string;
  distance: string;
  via?: string;
}

export async function buildOriginLegSegments(
  origin: RouteStop,
  firstStop: RouteStop,
  locale: string,
  options?: {
    preferredTransport?: string | null;
  }
): Promise<OriginLegSegment[]> {
  const from = { lat: origin.coordinates[0], lon: origin.coordinates[1] };
  const to = { lat: firstStop.coordinates[0], lon: firstStop.coordinates[1] };

  const straightLineKm = haversineKm(from.lat, from.lon, to.lat, to.lon);
  const mode: RouteLegMode =
    Number.isFinite(straightLineKm) && straightLineKm > 0 && straightLineKm <= 2
      ? "walk"
      : preferredTransportToLegMode(options?.preferredTransport);
  const metrics =
    (await computeLegMetrics(from, to, mode, locale)) ?? {
      duration: "—",
      distance: "—",
    };

  return [{ mode, ...metrics }];
}
