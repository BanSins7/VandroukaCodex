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

export function haversineKmFromDeparture(
  departure: { lat?: number; lng?: number },
  coordinates: [number, number],
  fallbackLat = 53.9006,
  fallbackLng = 27.559
): number {
  const lat = departure.lat ?? fallbackLat;
  const lng = departure.lng ?? fallbackLng;
  return haversineKm(lat, lng, coordinates[0], coordinates[1]);
}

type GeoPlace = { id: string; coordinates: [number, number] };

/** Greedy nearest-neighbor ordering from departure through catalog stops. */
export function orderPlacesFromDeparture<T extends GeoPlace>(
  places: T[],
  departure: { lat?: number; lng?: number },
  maxStops: number,
  fallbackLat = 53.9006,
  fallbackLng = 27.559
): { route: T[]; recommended: T[] } {
  if (places.length === 0) return { route: [], recommended: [] };

  const startLat = departure.lat ?? fallbackLat;
  const startLng = departure.lng ?? fallbackLng;
  const pool = new Map(places.map((place) => [place.id, place]));
  const route: T[] = [];
  let currentLat = startLat;
  let currentLng = startLng;

  while (route.length < maxStops && pool.size > 0) {
    let best: T | null = null;
    let bestKm = Infinity;

    for (const place of pool.values()) {
      const km = haversineKm(currentLat, currentLng, place.coordinates[0], place.coordinates[1]);
      if (km < bestKm) {
        bestKm = km;
        best = place;
      }
    }

    if (!best) break;
    route.push(best);
    pool.delete(best.id);
    currentLat = best.coordinates[0];
    currentLng = best.coordinates[1];
  }

  const recommended = [...pool.values()].sort(
    (a, b) =>
      haversineKm(startLat, startLng, a.coordinates[0], a.coordinates[1]) -
      haversineKm(startLat, startLng, b.coordinates[0], b.coordinates[1])
  );

  return { route, recommended };
}
