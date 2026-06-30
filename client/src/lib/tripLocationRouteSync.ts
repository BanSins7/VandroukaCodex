import type { CatalogLocation } from "@/types/tripLocationsCatalog";
import type { RouteLeg, RouteStop, RouteStopCost } from "@/types/tripRoute";
import type { TripBudgetAllocation } from "@/types/tripCreationState";
import { saveTripRoute } from "@/hooks/useTripWorkspaceSections";
import { catalogDisplayName } from "@/lib/catalogLocations";
import { resolveCatalogImageSrc } from "@/lib/catalogPhoto";
import { convertCurrency } from "@/lib/currencyRates";
import { generateHotelBookingUrl } from "@/lib/bookingUrls";
import { stopDayAndTime } from "@/lib/tripTravelDates";

export type RoutePlaceInput = {
  id: string;
  name: string;
  description: string;
  coordinates: [number, number];
  image?: string;
  city?: string;
  region?: string;
};

export type RouteEnhancementOptions = {
  tripDays?: number;
  travelerCount?: number;
  budgetAmount?: number;
  budgetCurrency?: string;
  budgetAllocation?: TripBudgetAllocation;
  startDate?: string;
  endDate?: string;
};

const FALLBACK_CURRENCY = "BYN";
const ACCOMMODATION_ROOM_NIGHT_BYN = 120;
const ACCOMMODATION_ROOM_NIGHT_MIN_BYN = 80;
const ACCOMMODATION_ROOM_NIGHT_MAX_BYN = 220;
const HOSTEL_BED_NIGHT_BYN = 60;
const LUNCH_PER_PERSON_BYN = 25;
const DINNER_PER_PERSON_BYN = 35;

function clampDays(value: number | undefined): number {
  if (!value || !Number.isFinite(value)) return 3;
  return Math.max(1, Math.min(14, Math.round(value)));
}

function normalizeCount(value: number | undefined): number {
  if (!value || !Number.isFinite(value)) return 1;
  return Math.max(1, Math.round(value));
}

function timeMinutes(time: string): number {
  const [hoursRaw, minutesRaw] = time.split(":");
  const hours = Number.parseInt(hoursRaw ?? "0", 10);
  const minutes = Number.parseInt(minutesRaw ?? "0", 10);
  if (!Number.isFinite(hours) || !Number.isFinite(minutes)) return 0;
  return hours * 60 + minutes;
}

function areaLabel(place: RoutePlaceInput | RouteStop): string {
  return place.city?.trim() || place.region?.trim() || place.name;
}

function slugPart(value: string): string {
  return (
    value
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 48) || "area"
  );
}

function buildRestaurantSearchUrl(area: string): string {
  const query = `restaurants near ${area}, Belarus`;
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`;
}

function allocatedLimitByn(category: "stay" | "food", options: RouteEnhancementOptions): number {
  const total = Number(options.budgetAmount ?? 0);
  const allocation = options.budgetAllocation;
  if (!Number.isFinite(total) || total <= 0 || !allocation) return 0;
  const percent = category === "stay" ? allocation.stay : allocation.food;
  const currency = options.budgetCurrency ?? FALLBACK_CURRENCY;
  return convertCurrency((total * percent) / 100, currency, FALLBACK_CURRENCY);
}

function estimateAccommodationNight(travelerCount: number): RouteStopCost {
  const rooms = Math.max(1, Math.ceil(travelerCount / 2));
  return {
    amount: rooms * ACCOMMODATION_ROOM_NIGHT_BYN,
    minAmount: Math.min(rooms * ACCOMMODATION_ROOM_NIGHT_MIN_BYN, travelerCount * HOSTEL_BED_NIGHT_BYN),
    maxAmount: rooms * ACCOMMODATION_ROOM_NIGHT_MAX_BYN,
    currency: FALLBACK_CURRENCY,
    estimated: true,
    source: "configured-fallback",
  };
}

function estimateMeal(type: "lunch" | "dinner", travelerCount: number): RouteStopCost {
  const perPerson = type === "lunch" ? LUNCH_PER_PERSON_BYN : DINNER_PER_PERSON_BYN;
  return {
    amount: travelerCount * perPerson,
    minAmount: Math.round(travelerCount * perPerson * 0.7),
    maxAmount: Math.round(travelerCount * perPerson * 1.5),
    currency: FALLBACK_CURRENCY,
    estimated: true,
    source: "configured-fallback",
  };
}

function buildCostRange(cost: RouteStopCost): string {
  if (cost.minAmount != null && cost.maxAmount != null) {
    return `${cost.minAmount}-${cost.maxAmount} ${cost.currency}`;
  }
  return `${cost.amount} ${cost.currency}`;
}

function accommodationDescription(area: string, cost: RouteStopCost, budgetTooLow: boolean): string {
  const base =
    `User-choice accommodation search near ${area}. No hotel name or booking price is confirmed. ` +
    `Estimated fallback range: ${buildCostRange(cost)}.`;
  if (!budgetTooLow) return base;
  return `${base} Budget is not enough for accommodation; consider a hostel, shorter trip, or higher budget.`;
}

function mealDescription(label: string, area: string, cost: RouteStopCost, budgetTooLow: boolean): string {
  const base =
    `Generic ${label.toLowerCase()} slot near ${area}. No restaurant name or menu price is confirmed. ` +
    `Estimated fallback range: ${buildCostRange(cost)}.`;
  if (!budgetTooLow) return base;
  return `${base} Food budget is tight; choose a cheaper option or adjust the plan.`;
}

function attractionStop(place: RoutePlaceInput, index: number, total: number, tripDays: number): RouteStop {
  const { day, time } = stopDayAndTime(index, total, tripDays);
  return {
    id: place.id,
    type: "attraction",
    placeId: place.id,
    day,
    time,
    name: place.name,
    description: place.description,
    coordinates: place.coordinates,
    image: place.image,
    tags: [],
    showStart: index === 0,
    city: place.city,
    region: place.region,
    source: "site-places",
    requiresUserChoice: false,
  };
}

function anchorForDay(attractions: RouteStop[], day: number): RouteStop {
  return (
    [...attractions].reverse().find((stop) => stop.day <= day) ??
    attractions.find((stop) => stop.day >= day) ??
    attractions[0]!
  );
}

function countMealSlots(attractionStops: RouteStop[], tripDays: number) {
  let lunchCount = 0;
  let dinnerCount = 0;
  for (let day = 1; day <= tripDays; day += 1) {
    const dayStops = attractionStops.filter((stop) => stop.day === day);
    if (dayStops.length === 0) continue;
    const shouldAddLunch = tripDays > 1 || dayStops.length >= 2 || attractionStops.length >= 3;
    if (shouldAddLunch) lunchCount += 1;
    if (day < tripDays) dinnerCount += 1;
  }
  return { lunchCount, dinnerCount };
}

function buildAccommodationStop(
  anchor: RouteStop,
  day: number,
  options: RouteEnhancementOptions,
  totalAccommodationByn: number
): RouteStop {
  const travelers = normalizeCount(options.travelerCount);
  const rooms = Math.max(1, Math.ceil(travelers / 2));
  const area = areaLabel(anchor);
  const cost = estimateAccommodationNight(travelers);
  const stayLimit = allocatedLimitByn("stay", options);
  const budgetTooLow = stayLimit > 0 && totalAccommodationByn > stayLimit;
  const actionUrl =
    generateHotelBookingUrl({
      city: area,
      checkIn: options.startDate,
      checkOut: options.endDate,
      guests: travelers,
      rooms,
    }) ?? undefined;

  return {
    id: `accommodation-day-${day}-${slugPart(area)}`,
    type: "accommodation",
    day,
    time: "21:00",
    name: `Accommodation near ${area}`,
    description: accommodationDescription(area, cost, budgetTooLow),
    coordinates: anchor.coordinates,
    tags: [
      {
        id: "accommodation",
        labelKey: "tripWorkspace.route.tags.accommodation",
        fallback: "Overnight stay",
        tone: budgetTooLow ? "warning" : "brand",
      },
      {
        id: "requires-user-choice",
        labelKey: "tripWorkspace.route.tags.requiresUserChoice",
        fallback: "Requires user choice",
        tone: "warning",
      },
    ],
    showStart: false,
    city: anchor.city,
    region: anchor.region,
    source: "external-search",
    requiresUserChoice: true,
    actionUrl,
    cost,
    estimatedDurationMinutes: 480,
  };
}

function buildMealStop(
  anchor: RouteStop,
  day: number,
  type: "lunch" | "dinner",
  options: RouteEnhancementOptions,
  totalFoodByn: number
): RouteStop {
  const travelers = normalizeCount(options.travelerCount);
  const area = areaLabel(anchor);
  const label = type === "lunch" ? "Lunch" : "Dinner";
  const cost = estimateMeal(type, travelers);
  const foodLimit = allocatedLimitByn("food", options);
  const budgetTooLow = foodLimit > 0 && totalFoodByn > foodLimit;

  return {
    id: `${type}-day-${day}-${slugPart(area)}`,
    type: "restaurant",
    day,
    time: type === "lunch" ? "13:00" : "18:30",
    name: `${label} near ${area}`,
    description: mealDescription(label, area, cost, budgetTooLow),
    coordinates: anchor.coordinates,
    tags: [
      {
        id: type,
        labelKey: `tripWorkspace.route.tags.${type}Nearby`,
        fallback: `${label} nearby`,
        tone: budgetTooLow ? "warning" : "neutral",
      },
      {
        id: "requires-user-choice",
        labelKey: "tripWorkspace.route.tags.requiresUserChoice",
        fallback: "Requires user choice",
        tone: "warning",
      },
    ],
    showStart: false,
    city: anchor.city,
    region: anchor.region,
    source: "external-search",
    requiresUserChoice: true,
    actionUrl: buildRestaurantSearchUrl(area),
    cost,
    estimatedDurationMinutes: type === "lunch" ? 60 : 75,
  };
}

export function resolveCatalogPlaces(
  ids: Iterable<string>,
  catalog: CatalogLocation[],
  locale = "ru",
): RoutePlaceInput[] {
  const byId = new Map(catalog.map((p) => [p.id, p]));
  const places: RoutePlaceInput[] = [];
  for (const id of ids) {
    const place = byId.get(id);
    if (!place) continue;
    places.push({
      id: place.id,
      name: catalogDisplayName(place, locale),
      description: place.description,
      coordinates: place.coordinates,
      image: resolveCatalogImageSrc(place),
      city: place.city,
      region: place.region,
    });
  }
  return places;
}

export function buildRoutePlanFromPlaces(
  places: RoutePlaceInput[],
  tripDays = 3,
  options: RouteEnhancementOptions = {}
): {
  stops: RouteStop[];
  legs: RouteLeg[];
} {
  const resolvedTripDays = clampDays(options.tripDays ?? tripDays);
  const travelers = normalizeCount(options.travelerCount);
  const attractions = places.map((place, index) =>
    attractionStop(place, index, places.length, resolvedTripDays)
  );
  if (attractions.length === 0) return { stops: [], legs: [] };

  const nights = Math.max(0, resolvedTripDays - 1);
  const totalAccommodationByn = nights * estimateAccommodationNight(travelers).amount;
  const mealSlots = countMealSlots(attractions, resolvedTripDays);
  const totalFoodByn =
    mealSlots.lunchCount * estimateMeal("lunch", travelers).amount +
    mealSlots.dinnerCount * estimateMeal("dinner", travelers).amount;

  const stops: RouteStop[] = [];
  for (let day = 1; day <= resolvedTripDays; day += 1) {
    const dayAttractions = attractions.filter((stop) => stop.day === day);
    stops.push(...dayAttractions);

    if (dayAttractions.length > 0) {
      const lunchAnchor = dayAttractions[Math.min(1, dayAttractions.length - 1)] ?? dayAttractions[0]!;
      const shouldAddLunch = resolvedTripDays > 1 || dayAttractions.length >= 2 || attractions.length >= 3;
      if (shouldAddLunch) {
        stops.push(buildMealStop(lunchAnchor, day, "lunch", options, totalFoodByn));
      }

      const dinnerAnchor = dayAttractions[dayAttractions.length - 1]!;
      if (day < resolvedTripDays) {
        stops.push(buildMealStop(dinnerAnchor, day, "dinner", options, totalFoodByn));
      }
    }

    if (day < resolvedTripDays) {
      stops.push(buildAccommodationStop(anchorForDay(attractions, day), day, options, totalAccommodationByn));
    }
  }

  const orderedStops = stops
    .sort((a, b) => a.day - b.day || timeMinutes(a.time) - timeMinutes(b.time) || a.id.localeCompare(b.id))
    .map((stop, position) => ({
      ...stop,
      showStart: position === 0,
    }));

  const legs = orderedStops.slice(0, -1).map((stop, index) => {
    const next = orderedStops[index + 1]!;
    return {
      id: `leg-${stop.id}-${next.id}`,
      fromStopId: stop.id,
      toStopId: next.id,
      mode: "drive" as const,
      duration: "-",
      distance: "-",
    };
  });

  return { stops: orderedStops, legs };
}

export async function syncLocationSelectionsToRoute(
  tripId: string,
  places: RoutePlaceInput[],
  tripDays = 3,
  options: RouteEnhancementOptions = {}
) {
  const plan = buildRoutePlanFromPlaces(places, tripDays, options);
  return saveTripRoute(tripId, plan);
}
