export type LatLngTuple = [number, number];

export const BELARUS_BOUNDS = {
  minLat: 51.2,
  maxLat: 56.3,
  minLng: 23.1,
  maxLng: 32.9,
};

export function isCoordInBelarus(lat: number, lng: number): boolean {
  return (
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= BELARUS_BOUNDS.minLat &&
    lat <= BELARUS_BOUNDS.maxLat &&
    lng >= BELARUS_BOUNDS.minLng &&
    lng <= BELARUS_BOUNDS.maxLng
  );
}

export function validateCoordinates(value: unknown): value is LatLngTuple {
  if (!Array.isArray(value) || value.length < 2) return false;
  const [lat, lng] = value;
  return isCoordInBelarus(Number(lat), Number(lng));
}

export function detectSwappedCoordinates(lat: number, lng: number): boolean {
  return !isCoordInBelarus(lat, lng) && isCoordInBelarus(lng, lat);
}

export function normalizeLatLng(
  value: unknown,
  fallback: LatLngTuple = [53.9023, 27.5619]
): LatLngTuple {
  if (!Array.isArray(value) || value.length < 2) return fallback;
  const lat = Number(value[0]);
  const lng = Number(value[1]);
  if (isCoordInBelarus(lat, lng)) return [lat, lng];
  if (detectSwappedCoordinates(lat, lng)) return [lng, lat];
  return fallback;
}

export function normalizeLatLngFromObject(
  value: Record<string, unknown>,
  fallback?: LatLngTuple
): LatLngTuple {
  return normalizeLatLng([value.lat, value.lon ?? value.lng], fallback);
}
