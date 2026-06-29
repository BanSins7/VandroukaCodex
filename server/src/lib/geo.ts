export function haversineKm(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

/** Higher score for places closer to departure (up to ~4 pts within ~50 km). */
export function proximityScore(km: number): number {
  if (!Number.isFinite(km) || km < 0) return 0;
  return Math.max(0, 4 - km / 55);
}

const BELARUS_BOUNDS = { minLat: 51.2, maxLat: 56.2, minLon: 23.1, maxLon: 32.9 };

export function isCoordInBelarus(lat: number, lon: number): boolean {
  return (
    lat >= BELARUS_BOUNDS.minLat &&
    lat <= BELARUS_BOUNDS.maxLat &&
    lon >= BELARUS_BOUNDS.minLon &&
    lon <= BELARUS_BOUNDS.maxLon
  );
}
