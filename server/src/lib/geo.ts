/**
 * Belarus bbox + helpers shared between server and client.
 *
 * Kept intentionally small so the file can be imported from both Next.js
 * (lib/coordinates.ts already exports a similar set on the client) and Express
 * without dragging in any other dependency.
 */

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
