export type RouteCoordinate = { lat: number; lng: number };
export type YandexMapsRouteMode = "auto" | "mt" | "pd";

function isValidCoordinate(point: RouteCoordinate): boolean {
  return Number.isFinite(point.lat)
    && Number.isFinite(point.lng)
    && point.lat >= -90
    && point.lat <= 90
    && point.lng >= -180
    && point.lng <= 180;
}

/**
 * Encode one coordinate as Yandex Maps `rtext` point.
 *
 * IMPORTANT — Yandex Maps rtext parameter uses **`latitude,longitude`** order,
 * NOT `longitude,latitude`. Verified empirically against
 * https://yandex.ru/maps/?rtext=53.9,27.55~53.5,26.5&rtt=auto (Minsk→Mir),
 * which opens a correct 102 km car route; the inverted order
 * (`lng,lat`, e.g. `26.5,53.5`) drops the user in the Arabian peninsula /
 * East Africa because Yandex reads the first number as latitude. The
 * official Maps URL constructor (the one used by the "share route" button on
 * the Yandex web UI) emits `lat,lng` pairs separated by `~`.
 */
function routePoint(point: RouteCoordinate): string {
  return `${point.lat},${point.lng}`;
}

/** Builds a coordinate-only Yandex Maps route. Text queries are rejected so
 * attraction titles can never silently become incorrect navigation points.
 * Points are joined with `~`; Yandex supports multi-waypoint routes this way. */
export function buildYandexMapsDirectionsUrl(
  from: RouteCoordinate,
  to: RouteCoordinate,
  mode: YandexMapsRouteMode = "auto",
  waypoints: ReadonlyArray<RouteCoordinate> = [],
): string | null {
  const points = [from, ...waypoints, to];
  if (points.length < 2 || points.some((point) => !isValidCoordinate(point))) return null;
  const params = new URLSearchParams({
    rtext: points.map(routePoint).join("~"),
    rtt: mode,
  });
  const url = `https://yandex.ru/maps/?${params.toString()}`;
  return isValidYandexMapsDirectionsUrl(url) ? url : null;
}

export function isValidYandexMapsDirectionsUrl(value: string): boolean {
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" || url.hostname !== "yandex.ru" || url.pathname !== "/maps/") return false;
    const mode = url.searchParams.get("rtt");
    if (mode !== "auto" && mode !== "mt" && mode !== "pd") return false;
    const points = (url.searchParams.get("rtext") ?? "").split("~");
    if (points.length < 2) return false;
    return points.every((value) => {
      // rtext uses lat,lng order (see routePoint comment for the research).
      const [latRaw, lngRaw, ...extra] = value.split(",");
      if (extra.length || latRaw == null || lngRaw == null) return false;
      return isValidCoordinate({ lat: Number(latRaw), lng: Number(lngRaw) });
    });
  } catch {
    return false;
  }
}

export function buildYandexMapsRouteFromStops(
  stops: ReadonlyArray<{ coordinates: [number, number] }>,
  mode: YandexMapsRouteMode = "auto",
): string | null {
  if (stops.length < 2) return null;
  const points = stops.map(({ coordinates: [lat, lng] }) => ({ lat, lng }));
  return buildYandexMapsDirectionsUrl(
    points[0]!,
    points[points.length - 1]!,
    mode,
    points.slice(1, -1),
  );
}

export function buildYandexMapsRouteSearchUrl(
  stops: ReadonlyArray<{ coordinates: [number, number] }>,
  query: string,
  mode: YandexMapsRouteMode = "auto",
): string | null {
  const text = query.trim();
  if (!text) return null;

  const points = stops
    .map(({ coordinates: [lat, lng] }) => ({ lat, lng }))
    .filter(isValidCoordinate);

  if (points.length >= 2) {
    const params = new URLSearchParams({
      rtext: points.map(routePoint).join("~"),
      rtt: mode,
      text,
    });
    return `https://yandex.ru/maps/?${params.toString()}`;
  }

  if (points.length === 1) {
    const [point] = points;
    const params = new URLSearchParams({
      ll: `${point.lng},${point.lat}`,
      z: "13",
      text,
    });
    return `https://yandex.ru/maps/?${params.toString()}`;
  }

  return `https://yandex.ru/maps/?${new URLSearchParams({ text }).toString()}`;
}
