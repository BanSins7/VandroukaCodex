import { CITY_TO_IATA, resolveIATA } from "@/lib/bookingUrls";
import type { Trip } from "@/store/tripsStore";
import type { TransportMode } from "@/types/tripTransportBooking";

const IATA_RE = /^[A-Z]{3}$/;

const BELARUS_CITY_ALIASES: Record<string, string> = {
  minsk: "minsk",
  "минск": "minsk",
  "мінск": "minsk",
  brest: "brest",
  "брест": "brest",
  "брэст": "brest",
  grodno: "grodno",
  hrodna: "grodno",
  "гродно": "grodno",
  "гродна": "grodno",
  vitebsk: "vitebsk",
  "витебск": "vitebsk",
  "віцебск": "vitebsk",
  gomel: "gomel",
  homel: "gomel",
  "гомель": "gomel",
  mogilev: "mogilev",
  mahilyow: "mogilev",
  "могилев": "mogilev",
  "могилёв": "mogilev",
  "магілёў": "mogilev",
  mir: "mir",
  "мир": "mir",
  nesvizh: "nesvizh",
  "несвиж": "nesvizh",
  "нясвіж": "nesvizh",
  baranovichi: "baranovichi",
  "барановичи": "baranovichi",
  orsha: "orsha",
  "орша": "orsha",
  molodechno: "molodechno",
  "молодечно": "molodechno",
  zaslavl: "zaslavl",
  "заславль": "zaslavl",
  slutsk: "slutsk",
  "слуцк": "slutsk",
  salihorsk: "salihorsk",
  soligorsk: "salihorsk",
  "солигорск": "salihorsk",
  "mir castle": "mir",
  "мирский": "mir",
  "мирский замок": "mir",
  "nesvizh castle": "nesvizh",
  "несвижский": "nesvizh",
  "несвижский замок": "nesvizh",
};

const BELARUS_CITY_LABELS: Record<string, string> = {
  minsk: "Минск",
  brest: "Брест",
  grodno: "Гродно",
  vitebsk: "Витебск",
  gomel: "Гомель",
  mogilev: "Могилёв",
  mir: "Мир",
  nesvizh: "Несвиж",
  baranovichi: "Барановичи",
  orsha: "Орша",
  molodechno: "Молодечно",
  zaslavl: "Заславль",
  slutsk: "Слуцк",
  salihorsk: "Солигорск",
};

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
  const cityA = cityAliasKey(a);
  const cityB = cityAliasKey(b);
  if (cityA && cityB && cityA === cityB) return true;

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

function getTripFinalCity(trip: Trip | undefined): string {
  const route = trip?.route;
  const fromDestination = parseDestination(route?.destination);
  if (fromDestination) return fromDestination;

  const routePoints = route?.points ?? trip?.routePoints ?? [];
  const finalPoint = routePoints[routePoints.length - 1]?.name;
  if (finalPoint) return finalPoint;

  const previews = trip?.locationPreviews ?? [];
  const finalPreview = previews[previews.length - 1]?.name;
  if (finalPreview) return finalPreview;

  return getTripDestinationCity(trip);
}

function belarusCityFromTripPoint(point: { name?: string; city?: string; region?: string } | undefined): string | undefined {
  const direct = firstNonEmpty(point?.city, point?.region, point?.name);
  const key = cityAliasKey(direct);
  return key ? BELARUS_CITY_LABELS[key] : undefined;
}

function getBelarusFlightDestinationCity(trip: Trip | undefined): string {
  const candidates: Array<string | undefined> = [
    getTripFinalCity(trip),
    getTripDestinationCity(trip),
    ...((trip?.route?.points ?? []) as Array<{ name?: string; city?: string; region?: string }>).map(belarusCityFromTripPoint),
    ...((trip?.routePoints ?? []) as Array<{ name?: string; city?: string; region?: string }>).map(belarusCityFromTripPoint),
    ...(trip?.locationPreviews ?? []).map((point) => point.name),
  ];

  for (const candidate of candidates) {
    const key = cityAliasKey(candidate);
    if (key && BELARUS_CITY_LABELS[key]) return BELARUS_CITY_LABELS[key];
  }

  return BELARUS_CITY_LABELS.minsk;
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

function normalizeLookup(input: string | undefined | null): string {
  return (input ?? "")
    .trim()
    .toLowerCase()
    .replace(/ё/g, "е")
    .replace(/\s+/g, " ");
}

function cityAliasKey(input: string | undefined | null): string | undefined {
  const firstPart = normalizeLookup(input?.split(",")[0]);
  const full = normalizeLookup(input);
  const normalized = firstPart || full;
  if (!normalized) return undefined;

  if (BELARUS_CITY_ALIASES[normalized]) return BELARUS_CITY_ALIASES[normalized];

  const words = normalized.split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  const match = Object.entries(BELARUS_CITY_ALIASES).find(([alias]) => {
    if (words.includes(alias)) return true;
    if (alias.length < 4) return false;
    return normalized.includes(alias) || full.includes(alias) || alias.includes(normalized);
  });
  return match?.[1];
}

function looksLikeBelarusCountry(input: string | undefined | null): boolean {
  const normalized = normalizeLookup(input);
  return normalized.includes("belarus") || normalized.includes("беларус");
}

function departureLooksForeign(trip: Trip | undefined): boolean {
  const departure = trip?.creationState?.departureLocation;
  const city = getDepartureCity(trip);
  if (cityAliasKey(city)) return false;
  if (looksLikeBelarusCountry(departure?.country) || looksLikeBelarusCountry(departure?.label)) return false;
  return Boolean(city.trim() && resolveIATA(city, ""));
}

function toTrainCityLabel(input: string): string {
  const trimmed = input.trim();
  if (!trimmed) return BELARUS_CITY_LABELS.minsk;

  const key = cityAliasKey(trimmed);
  if (key && BELARUS_CITY_LABELS[key]) return BELARUS_CITY_LABELS[key];

  return toCityLabel(trimmed);
}

export function getTransportRouteLabels(
  mode: Extract<TransportMode, "flight" | "train" | "bus">,
  from: string,
  to: string
): { from: string; to: string } {
  if (mode === "flight") {
    return {
      from: resolveIATA(from),
      to: resolveIATA(to),
    };
  }

  if (mode === "bus") {
    return {
      from: toTrainCityLabel(from),
      to: toTrainCityLabel(to),
    };
  }

  return {
    from: toTrainCityLabel(from),
    to: toTrainCityLabel(to),
  };
}

export function isBelarusDomesticTrip(trip: Trip | undefined): boolean {
  const departure = trip?.creationState?.departureLocation;
  const departureCity = getDepartureCity(trip);
  const destinationCity = getTripFinalCity(trip);
  const departureIsBelarus =
    Boolean(cityAliasKey(departureCity)) ||
    looksLikeBelarusCountry(departure?.country) ||
    looksLikeBelarusCountry(departure?.label);
  const destinationIsBelarus = Boolean(cityAliasKey(destinationCity));

  return departureIsBelarus && destinationIsBelarus;
}

export function isBelarusDomesticRoute(from: string | undefined, to: string | undefined): boolean {
  return Boolean(cityAliasKey(from)) && Boolean(cityAliasKey(to));
}

/** Default transport search endpoints derived from trip departure + destination. */
export function getTripTransportEndpoints(
  trip: Trip | undefined,
  mode: TransportMode
): { from: string; to: string } {
  const departureCity = getDepartureCity(trip);
  let destinationCity = getTripDestinationCity(trip);

  if (mode === "flight" && departureLooksForeign(trip)) {
    destinationCity = getBelarusFlightDestinationCity(trip);
  }

  if (citiesEquivalent(departureCity, destinationCity)) {
    destinationCity =
      findAlternateStop(trip, departureCity) ?? domesticFallback(mode);
  }

  if (mode === "flight") {
    const labels = getTransportRouteLabels("flight", departureCity, destinationCity);
    if (labels.from === labels.to) {
      return getTransportRouteLabels("flight", departureCity, BELARUS_CITY_LABELS.minsk);
    }
    return labels;
  }

  if (mode === "bus") {
    return getTransportRouteLabels("bus", departureCity, destinationCity);
  }

  return getTransportRouteLabels("train", departureCity, destinationCity);
}

export function formatTransportRouteHint(from: string, to: string): string {
  return `${from.trim()} → ${to.trim()}`;
}
