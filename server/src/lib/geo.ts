/** Belarus bbox — shared with geocoder and map validation. */

export const BELARUS_BOUNDS = {
  minLat: 51.2,
  maxLat: 56.3,
  minLon: 23.1,
  maxLon: 32.9,
};

export function isCoordInBelarus(lat: number, lon: number): boolean {
  return (
    Number.isFinite(lat) &&
    Number.isFinite(lon) &&
    lat >= BELARUS_BOUNDS.minLat &&
    lat <= BELARUS_BOUNDS.maxLat &&
    lon >= BELARUS_BOUNDS.minLon &&
    lon <= BELARUS_BOUNDS.maxLon
  );
}
