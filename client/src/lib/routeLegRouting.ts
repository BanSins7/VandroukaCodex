import {
  calculateLegSegmentRoute,
  type Coordinates,
  type LegSegmentMode,
} from "@/lib/mapApi";
import type { RouteLeg, RouteLegMode, RouteStop } from "@/types/tripRoute";
import { haversineKm } from "@/lib/routeGeo";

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
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.max(1, Math.round((seconds % 3600) / 60));
  if (hours > 0) {
    return locale.startsWith("ru")
      ? `${hours} ч ${minutes} мин`
      : `${hours} h ${minutes} min`;
  }
  return locale.startsWith("ru") ? `${minutes} мин` : `${minutes} min`;
}

function estimatedModeMinutes(distanceKm: number, mode: RouteLegMode): number {
  const safeKm = Math.max(0.05, distanceKm);
  switch (mode) {
    case "walk":
      return Math.max(2, Math.round((safeKm / 4.8) * 60));
    case "train":
      return Math.max(10, Math.round((safeKm / 70) * 60 + 12));
    case "bus":
    case "transit":
      return Math.max(5, Math.round((safeKm / 32) * 60 + 6));
    case "flight":
      return Math.max(45, Math.round((safeKm / 500) * 60 + 45));
    default:
      return Math.max(3, Math.round((safeKm / 45) * 60 + 3));
  }
}

export async function computeLegMetrics(
  from: Coordinates,
  to: Coordinates,
  mode: RouteLegMode,
  locale: string
): Promise<{ duration: string; distance: string } | null> {
  const result = await calculateLegSegmentRoute(from, to, mode as LegSegmentMode);
  if (result) {
    return {
      duration: formatRouteDuration(result.duration, locale),
      distance: formatRouteDistance(result.distance, locale),
    };
  }

  // Rail-aware geometry is not always available from the local router. Keep the
  // user's selected transport mode usable with a deterministic distance/time
  // estimate instead of leaving stale metrics from the previous mode.
  const km = haversineKm(from.lat, from.lon, to.lat, to.lon);
  if (!Number.isFinite(km) || km <= 0) return null;
  return {
    duration: `≈${formatRouteDuration(estimatedModeMinutes(km, mode) * 60, locale)}`,
    distance: formatRouteDistance(km * 1000, locale),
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

      return { ...leg, mode: effectiveMode, duration: metrics.duration, distance: metrics.distance };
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
