/** Notify route / calendar / locations views to refetch backend itinerary data. */
export function dispatchItineraryUpdated(tripId: string): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent("trip-route-updated", { detail: { tripId } }));
  window.dispatchEvent(new CustomEvent("trip-calendar-updated", { detail: { tripId } }));
}

/** Match a route stop to a catalog location id by coordinates or name. */
export function matchCatalogLocationId(
  stop: { name: string; coordinates: [number, number] },
  catalog: Array<{ id: string; name: string; coordinates: [number, number] }>
): string | null {
  const eps = 0.02;
  for (const place of catalog) {
    const [lat, lng] = place.coordinates;
    const [stopLat, stopLng] = stop.coordinates;
    if (Math.abs(lat - stopLat) < eps && Math.abs(lng - stopLng) < eps) {
      return place.id;
    }
  }
  const normalized = stop.name.trim().toLowerCase();
  for (const place of catalog) {
    if (place.name.trim().toLowerCase() === normalized) return place.id;
  }
  return null;
}
