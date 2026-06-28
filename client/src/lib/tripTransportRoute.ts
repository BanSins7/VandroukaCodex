import { CITY_TO_IATA, resolveIATA } from "@/lib/bookingUrls";
import type { Trip } from "@/store/tripsStore";
import type { TransportMode } from "@/types/tripTransportBooking";

const IATA_RE = /^[A-Z]{3}$/;

function firstNonEmpty(...values: (string | undefined | null)[]): string | undefined {
  for (const value of values) {
    const trimmed = value?.trim();
    if (trimmed) return trimmed;
  }
  return undefined;
}

function parseDestination(raw: string | undefined): string | undefined {
  if (!raw?.trim()) return undefined;
  const parts = raw.split(/\s*[→–—\->]\s*/);
  return parts[parts.length - 1]?.trim() || raw.trim();
}

function citiesEquivalent(a: string, b: string): boolean {
  const codeA = resolveIATA(a, "");
  const codeB = resolveIATA(b, "");
  if (codeA && codeB && codeA === codeB) return true;
  return a.trim().toLowerCase() === b.trim().toLowerCase();
}

function getDepartureCity(trip: Trip | undefined): string {
  const departure = trip?.creationState?.departureLocation;
  return firstNonEmpty(departure?.city, departure?.label?.split(",")[0]) ?? "Minsk";
}

function getTripDestinationCity(trip: Trip | undefined): string {
  const route = trip?.route;
  const fromDestination = parseDestination(route?.destination);
  if (fromDestination) return fromDestination;

  const pointName = route?.points?.[0]?.name ?? trip?.routePoints?.[0]?.name;
  if (pointName) return pointName;

  const preview = trip?.locationPreviews?.[0]?.name;
  if (preview) return preview;

  return getDepartureCity(trip);
}

function findAlternateStop(trip: Trip | undefined, exclude: string): string | undefined {
  for (const point of trip?.route?.points ?? []) {
    if (point.name && !citiesEquivalent(point.name, exclude)) return point.name;
  }
  for (const point of trip?.routePoints ?? []) {
    if (point.name && !citiesEquivalent(point.name, exclude)) return point.name;
  }
  return undefined;
}

function domesticFallback(mode: TransportMode): string {
  if (mode === "bus") return "Grodno";
  return "Brest";
}

function toCityLabel(input: string): string {
  const trimmed = input.trim();
  if (!trimmed) return "Minsk";
  if (IATA_RE.test(trimmed)) {
    const upper = trimmed.toUpperCase();
    const english = Object.entries(CITY_TO_IATA).find(
      ([key, code]) => code === upper && /^[A-Za-z]/.test(key)
    );
    return english?.[0] ?? trimmed;
  }
  return trimmed;
}

/** Default transport search endpoints derived from trip departure + destination. */
export function getTripTransportEndpoints(
  trip: Trip | undefined,
  mode: TransportMode
): { from: string; to: string } {
  const departureCity = getDepartureCity(trip);
  let destinationCity = getTripDestinationCity(trip);

  if (citiesEquivalent(departureCity, destinationCity)) {
    destinationCity =
      findAlternateStop(trip, departureCity) ?? domesticFallback(mode);
  }

  if (mode === "flight") {
    return {
      from: resolveIATA(departureCity),
      to: resolveIATA(destinationCity),
    };
  }

  return {
    from: toCityLabel(departureCity),
    to: toCityLabel(destinationCity),
  };
}

export function formatTransportRouteHint(from: string, to: string): string {
  return `${from.trim()} → ${to.trim()}`;
}
