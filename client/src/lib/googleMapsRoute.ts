type MapStop = {
  coordinates: [number, number];
};

/** Google Maps directions between trip stops (not from the user's current GPS). */
export function buildGoogleMapsRouteUrl(
  stops: ReadonlyArray<MapStop>,
  fromIndex = 0
): string | null {
  const slice = stops.slice(fromIndex);
  if (slice.length === 0) return null;

  if (slice.length === 1) {
    const [lat, lng] = slice[0]!.coordinates;
    return `https://www.google.com/maps/search/?api=1&query=${lat},${lng}`;
  }

  const origin = slice[0]!.coordinates;
  const destination = slice[slice.length - 1]!.coordinates;
  const waypoints = slice
    .slice(1, -1)
    .map((stop) => `${stop.coordinates[0]},${stop.coordinates[1]}`)
    .join("|");

  const params = new URLSearchParams({
    api: "1",
    origin: `${origin[0]},${origin[1]}`,
    destination: `${destination[0]},${destination[1]}`,
    travelmode: "driving",
  });

  if (waypoints) params.set("waypoints", waypoints);

  return `https://www.google.com/maps/dir/?${params.toString()}`;
}

export function buildGoogleMapsPlaceUrl(coords: [number, number]): string {
  return `https://www.google.com/maps/search/?api=1&query=${coords[0]},${coords[1]}`;
}
