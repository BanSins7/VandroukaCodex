export type ExternalMapProvider = "google" | "yandex" | "apple";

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
