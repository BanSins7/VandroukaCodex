export type TransitSegmentMode =
  | "walk"
  | "city_bus"
  | "city_trolleybus"
  | "city_tram"
  | "metro"
  | "train"
  | "suburban"
  | "intercity_bus"
  | "taxi_warning";

export type TransitSegmentSource =
  | "yandex-maps"
  | "yandex-rasp"
  | "operator"
  | "manual-warning";

export type TransitPoint = {
  name: string;
  coordinates?: [number, number];
  stopCode?: string;
};

export type TransitRouteSegment = {
  mode: TransitSegmentMode;
  source: TransitSegmentSource;
  from: TransitPoint;
  to: TransitPoint;
  departureTime?: string | null;
  arrivalTime?: string | null;
  durationMinutes: number;
  routeNumber?: string | null;
  routeName?: string | null;
  geometry?: [number, number][];
  warnings?: string[];
};

export type TransitRoute = {
  mode: "transit";
  source: "combined";
  status: "confirmed" | "partial" | "skipped" | "unavailable";
  from: TransitPoint;
  to: TransitPoint;
  departureTime?: string | null;
  arrivalTime?: string | null;
  durationMinutes?: number | null;
  segments: TransitRouteSegment[];
  warnings?: string[];
};

export function validateTransitRoute(route: TransitRoute): string[] {
  const errors: string[] = [];
  if (route.mode !== "transit") errors.push("route.mode must be transit");
  if (!Array.isArray(route.segments) || route.segments.length === 0) {
    errors.push("transit route must contain concrete segments");
    return errors;
  }

  route.segments.forEach((segment, index) => {
    if (!segment.mode) errors.push(`segments[${index}].mode missing`);
    if (!segment.source) errors.push(`segments[${index}].source missing`);
    if (!segment.from?.name) errors.push(`segments[${index}].from.name missing`);
    if (!segment.to?.name) errors.push(`segments[${index}].to.name missing`);
    if (!Number.isFinite(segment.durationMinutes) || segment.durationMinutes < 0) {
      errors.push(`segments[${index}].durationMinutes invalid`);
    }
    if (segment.mode !== "walk" && segment.mode !== "taxi_warning" && !segment.routeNumber && !segment.routeName) {
      errors.push(`segments[${index}] ${segment.mode} missing routeNumber/routeName`);
    }
    if (segment.geometry && segment.geometry.length < 2) {
      errors.push(`segments[${index}].geometry must contain at least two points`);
    }
  });

  for (let index = 1; index < route.segments.length; index += 1) {
    const previous = route.segments[index - 1]!;
    const current = route.segments[index]!;
    const previousArrival = previous.arrivalTime ? Date.parse(previous.arrivalTime) : Number.NaN;
    const currentDeparture = current.departureTime ? Date.parse(current.departureTime) : Number.NaN;
    if (Number.isFinite(previousArrival) && Number.isFinite(currentDeparture) && currentDeparture < previousArrival) {
      errors.push(`segments[${index}] departs before previous segment arrives`);
    }
  }

  const hasDrive = route.segments.some((segment) => segment.mode === ("drive" as TransitSegmentMode));
  if (hasDrive) errors.push("transit route must not contain drive segments");

  return errors;
}
