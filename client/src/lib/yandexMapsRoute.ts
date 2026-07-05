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

function routePoint(point: RouteCoordinate): string {
  // Yandex Maps rtext uses longitude,latitude order.
  return `${point.lng},${point.lat}`;
}

/** Builds a coordinate-only Yandex Maps route. Text queries are rejected so
 * attraction titles can never silently become incorrect navigation points. */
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
      const [lngRaw, latRaw, ...extra] = value.split(",");
      if (extra.length || lngRaw == null || latRaw == null) return false;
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
