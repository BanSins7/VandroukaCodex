import { buildGoogleMapsRouteUrl } from "./googleMapsRoute";

export type ExternalMapProvider = "google" | "yandex" | "apple";

export type MapRouteStop = {
  coordinates: [number, number];
};

function normalizeRouteCoords(stops: ReadonlyArray<MapRouteStop>): [number, number][] {
  return stops
    .map((stop) => stop.coordinates)
    .filter(([lat, lng]) => Number.isFinite(lat) && Number.isFinite(lng));
}

/** Google Maps — place search by coordinates. */
export function buildGoogleMapsPlaceUrl(coords: [number, number]): string {
  return `https://www.google.com/maps/search/?api=1&query=${coords[0]},${coords[1]}`;
}

/** Yandex Maps — web map centered on a point (lon, lat order). */
export function buildYandexMapsPlaceUrl(coords: [number, number]): string {
  const [lat, lng] = coords;
  return `https://yandex.ru/maps/?pt=${lng},${lat}&z=16&l=map`;
}

/** Apple Maps — place at coordinates. */
export function buildAppleMapsPlaceUrl(coords: [number, number]): string {
  const [lat, lng] = coords;
  return `https://maps.apple.com/?ll=${lat},${lng}&q=${lat},${lng}`;
}

export function buildExternalMapPlaceUrl(
  provider: ExternalMapProvider,
  coords: [number, number]
): string {
  switch (provider) {
    case "yandex":
      return buildYandexMapsPlaceUrl(coords);
    case "apple":
      return buildAppleMapsPlaceUrl(coords);
    default:
      return buildGoogleMapsPlaceUrl(coords);
  }
}

/** Yandex Maps — multi-stop driving route (lat,lon pairs joined with ~). */
export function buildYandexMapsRouteUrl(stops: ReadonlyArray<MapRouteStop>): string | null {
  const coords = normalizeRouteCoords(stops);
  if (coords.length === 0) return null;
  if (coords.length === 1) return buildYandexMapsPlaceUrl(coords[0]!);

  const rtext = coords.map(([lat, lng]) => `${lat},${lng}`).join("~");
  return `https://yandex.ru/maps/?rtext=${rtext}&rtt=auto`;
}

/** Apple Maps — driving directions through all stops in order. */
export function buildAppleMapsRouteUrl(stops: ReadonlyArray<MapRouteStop>): string | null {
  const coords = normalizeRouteCoords(stops);
  if (coords.length === 0) return null;
  if (coords.length === 1) return buildAppleMapsPlaceUrl(coords[0]!);

  const params = new URLSearchParams({ dirflg: "d" });
  const [origin, ...rest] = coords;
  params.set("saddr", `${origin![0]},${origin![1]}`);
  for (const [lat, lng] of rest) {
    params.append("daddr", `${lat},${lng}`);
  }
  return `https://maps.apple.com/?${params.toString()}`;
}

export function buildExternalMapRouteUrl(
  provider: ExternalMapProvider,
  stops: ReadonlyArray<MapRouteStop>
): string | null {
  switch (provider) {
    case "yandex":
      return buildYandexMapsRouteUrl(stops);
    case "apple":
      return buildAppleMapsRouteUrl(stops);
    default:
      return buildGoogleMapsRouteUrl(stops);
  }
}
