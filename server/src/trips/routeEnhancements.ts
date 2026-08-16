import { convertCurrency } from "../lib/currency.js";
import type { TripCreationState } from "./creationState.js";

export type RouteStopType =
  | "attraction"
  | "accommodation"
  | "restaurant"
  | "transport"
  | "fuel"
  | "walk"
  | "note"
  | "free-day"
  | "service"
  | "start"
  | "custom";

export type RouteStopSource =
  | "site-places"
  | "provider"
  | "external-search"
  | "estimated"
  | "user-choice";

export type RouteStopCost = {
  amount: number;
  currency: string;
  estimated: boolean;
  source?: string;
  minAmount?: number;
  maxAmount?: number;
};

export type RouteStopTagInput = {
  id: string;
  labelKey: string;
  fallback: string;
  tone?: "brand" | "success" | "warning" | "neutral";
};

export type RoutePlaceInput = {
  id: string;
  name: string;
  description: string;
  lat: number;
  lng: number;
  image?: string | null;
  city?: string | null;
  region?: string | null;
};

export type PlannedRouteStop = {
  id: string;
  type: RouteStopType;
  placeId?: string;
  day: number;
  time: string;
  name: string;
  description: string;
  lat: number;
  lng: number;
  image?: string | null;
  tags: RouteStopTagInput[];
  showStart?: boolean;
  position: number;
  city?: string | null;
  region?: string | null;
  source: RouteStopSource;
  requiresUserChoice?: boolean;
  actionUrl?: string | null;
  cost?: RouteStopCost | null;
  estimatedDurationMinutes?: number | null;
};

export type PlannedRouteLeg = {
  id: string;
  fromStopId: string;
  toStopId: string;
  mode: "drive" | "bus" | "train" | "flight" | "walk" | "transit";
  duration: string;
  distance: string;
  via?: string | null;
};

export type PlannedRoute = {
  stops: PlannedRouteStop[];
  legs: PlannedRouteLeg[];
};

export type RouteEnhancementOptions = {
  tripDays?: number;
  travelerCount?: number;
  budgetAmount?: number;
  budgetCurrency?: string;
  budgetAllocation?: TripCreationState["budgetAllocation"];
  startDate?: string;
  endDate?: string;
  preferredTransport?: string | null;
};

type PlannedRouteLegMode = PlannedRouteLeg["mode"];

function preferredTransportToLegMode(preferred?: string | null): PlannedRouteLegMode {
  switch (preferred) {
    case "train":
      return "train";
    case "bus":
      return "bus";
    case "mixed":
      return "transit";
    default:
      return "drive";
  }
}

const FALLBACK_CURRENCY = "BYN";
const ACCOMMODATION_ROOM_NIGHT_BYN = 120;
const ACCOMMODATION_ROOM_NIGHT_MIN_BYN = 80;
const ACCOMMODATION_ROOM_NIGHT_MAX_BYN = 220;
const HOSTEL_BED_NIGHT_BYN = 60;
const LUNCH_PER_PERSON_BYN = 25;
const DINNER_PER_PERSON_BYN = 35;
const WALKABLE_LEG_KM = 2;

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

function stopDayAndTime(index: number, total: number, tripDays: number): { day: number; time: string } {
  const days = Math.max(1, tripDays);
  const slotsPerDay = 2;

  if (total <= days) {
    return {
      day: Math.min(index + 1, days),
      time: `${String(10 + (index % 2) * 4).padStart(2, "0")}:00`,
    };
  }

  const clampedIndex = Math.min(index, days * slotsPerDay - 1);
  const day = Math.min(Math.floor(clampedIndex / slotsPerDay) + 1, days);
  const slotInDay = clampedIndex % slotsPerDay;
  return {
    day,
    time: `${String(10 + slotInDay * 4).padStart(2, "0")}:00`,
  };
}

function formatTime(minutes: number): string {
  const safe = Math.max(0, Math.min(23 * 60 + 59, Math.round(minutes)));
  return `${String(Math.floor(safe / 60)).padStart(2, "0")}:${String(safe % 60).padStart(2, "0")}`;
}

function distanceKm(a: Pick<RoutePlaceInput, "lat" | "lng">, b: Pick<RoutePlaceInput, "lat" | "lng">): number {
  if (![a.lat, a.lng, b.lat, b.lng].every(Number.isFinite)) return 0;
  const radius = 6371;
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLng = ((b.lng - a.lng) * Math.PI) / 180;
  const s1 = Math.sin(dLat / 2);
  const s2 = Math.sin(dLng / 2);
  const h = s1 * s1 + Math.cos((a.lat * Math.PI) / 180) * Math.cos((b.lat * Math.PI) / 180) * s2 * s2;
  return 2 * radius * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

function travelMinutes(previous: RoutePlaceInput | undefined, next: RoutePlaceInput): number {
  if (!previous) return 0;
  const km = distanceKm(previous, next);
  if (km <= 0) return 15;
  return Math.max(15, Math.round((km / 55) * 60 + 10));
}

function scheduleAttractions(places: RoutePlaceInput[], tripDays: number): Array<{ day: number; time: string; visitMinutes: number }> {
  const days = Math.max(1, Math.min(14, Math.round(tripDays || 3)));
  const startMinutes = 9 * 60 + 30;
  const latestStart = 17 * 60 + 30;
  const dayEnd = 19 * 60;
  let day = 1;
  let cursor = startMinutes;

  return places.map((place, index) => {
    const move = travelMinutes(places[index - 1], place);
    const visit = 120;
    const proposed = cursor + (index === 0 ? 0 : move);
    if (proposed + visit > dayEnd && day < days) {
      day += 1;
      cursor = startMinutes;
    } else {
      cursor = proposed;
    }
    const slot = { day, time: formatTime(Math.min(cursor, latestStart)), visitMinutes: visit };
    cursor = Math.min(dayEnd, cursor + visit + 30);
    return slot;
  });
}

function areaLabel(place: RoutePlaceInput | PlannedRouteStop): string {
  return place.city?.trim() || place.region?.trim() || place.name;
}

function slugPart(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48) || "area";
}

function buildHotelSearchUrl(params: {
  city: string;
  startDate?: string;
  endDate?: string;
  guests: number;
  rooms: number;
}): string {
  const search = new URLSearchParams({
    text: `отели гостиницы ${params.city} Беларусь ${Math.max(1, params.guests)} гостей`,
  });
  if (params.startDate) search.set("checkin", params.startDate);
  if (params.endDate) search.set("checkout", params.endDate);
  if (params.rooms > 1) search.set("rooms", String(Math.max(1, params.rooms)));
  return `https://yandex.ru/maps/?${search.toString()}`;
}

function buildRestaurantSearchUrl(area: string): string {
  const query = `кафе ресторан ${area} Беларусь`;
  return `https://yandex.ru/maps/?${new URLSearchParams({ text: query }).toString()}`;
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

function buildAccommodationStop(
  anchor: PlannedRouteStop,
  day: number,
  options: RouteEnhancementOptions,
  totalAccommodationByn: number
): PlannedRouteStop {
  const travelers = normalizeCount(options.travelerCount);
  const rooms = Math.max(1, Math.ceil(travelers / 2));
  const area = areaLabel(anchor);
  const cost = estimateAccommodationNight(travelers);
  const stayLimit = allocatedLimitByn("stay", options);
  const budgetTooLow = stayLimit > 0 && totalAccommodationByn > stayLimit;

  return {
    id: `accommodation-day-${day}-${slugPart(area)}`,
    type: "accommodation",
    day,
    time: "21:00",
    name: `Accommodation near ${area}`,
    description: accommodationDescription(area, cost, budgetTooLow),
    lat: anchor.lat,
    lng: anchor.lng,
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
    position: 0,
    city: anchor.city,
    region: anchor.region,
    source: "external-search",
    requiresUserChoice: true,
    actionUrl: buildHotelSearchUrl({
      city: area,
      startDate: options.startDate,
      endDate: options.endDate,
      guests: travelers,
      rooms,
    }),
    cost,
    estimatedDurationMinutes: 480,
  };
}

function buildMealStop(
  anchor: PlannedRouteStop,
  day: number,
  type: "lunch" | "dinner",
  options: RouteEnhancementOptions,
  totalFoodByn: number
): PlannedRouteStop {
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
    lat: anchor.lat,
    lng: anchor.lng,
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
    position: 0,
    city: anchor.city,
    region: anchor.region,
    source: "external-search",
    requiresUserChoice: true,
    actionUrl: buildRestaurantSearchUrl(area),
    cost,
    estimatedDurationMinutes: type === "lunch" ? 60 : 75,
  };
}

function buildFreeDayStop(anchor: PlannedRouteStop, day: number): PlannedRouteStop {
  return {
    id: `free-day-${day}`,
    type: "free-day",
    day,
    time: "10:00",
    name: "День свободен: уменьшите даты поездки",
    description:
      "В маршруте нет подтверждённых мест на этот день. Уменьшите даты поездки.",
    lat: anchor.lat,
    lng: anchor.lng,
    tags: [
      {
        id: "planning-prompt",
        labelKey: "tripWorkspace.route.tags.requiresUserChoice",
        fallback: "Requires user choice",
        tone: "warning",
      },
    ],
    showStart: false,
    position: 0,
    city: anchor.city,
    region: anchor.region,
    source: "user-choice",
    requiresUserChoice: true,
    cost: null,
    estimatedDurationMinutes: 0,
  };
}

function countMealSlots(attractionStops: PlannedRouteStop[], tripDays: number): {
  lunchCount: number;
  dinnerCount: number;
} {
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

function anchorForDay(attractions: PlannedRouteStop[], day: number): PlannedRouteStop {
  return (
    [...attractions].reverse().find((stop) => stop.day <= day) ??
    attractions.find((stop) => stop.day >= day) ??
    attractions[0]!
  );
}

function attractionStop(place: RoutePlaceInput, index: number, slot: { day: number; time: string; visitMinutes: number }): PlannedRouteStop {
  return {
    id: place.id,
    type: "attraction",
    placeId: place.id,
    day: slot.day,
    time: slot.time,
    name: place.name,
    description: place.description,
    lat: place.lat,
    lng: place.lng,
    image: place.image,
    tags: [],
    showStart: index === 0,
    position: index,
    city: place.city,
    region: place.region,
    source: "site-places",
    requiresUserChoice: false,
    estimatedDurationMinutes: slot.visitMinutes,
  };
}

export function buildEnhancedRoutePlanFromPlaces(
  places: RoutePlaceInput[],
  options: RouteEnhancementOptions = {}
): PlannedRoute {
  const tripDays = clampDays(options.tripDays);
  const travelers = normalizeCount(options.travelerCount);
  const slots = scheduleAttractions(places, tripDays);
  const attractions = places.map((place, index) => attractionStop(place, index, slots[index]!));
  if (attractions.length === 0) return { stops: [], legs: [] };

  const nights = Math.max(0, tripDays - 1);
  const accommodationNightCost = estimateAccommodationNight(travelers).amount;
  const totalAccommodationByn = nights * accommodationNightCost;
  const mealSlots = countMealSlots(attractions, tripDays);
  const totalFoodByn =
    mealSlots.lunchCount * estimateMeal("lunch", travelers).amount +
    mealSlots.dinnerCount * estimateMeal("dinner", travelers).amount;

  const stops: PlannedRouteStop[] = [];
  const activeRouteDays = new Set(attractions.map((stop) => stop.day));
  const maxActiveDay = Math.max(...activeRouteDays);
  const accommodationByArea = new Map<string, number>();

  for (let day = 1; day <= tripDays; day += 1) {
    const dayAttractions = attractions.filter((stop) => stop.day === day);
    stops.push(...dayAttractions);

    if (dayAttractions.length > 0) {
      const lunchAnchor = dayAttractions[Math.min(1, dayAttractions.length - 1)] ?? dayAttractions[0]!;
      const shouldAddLunch = tripDays > 1 || dayAttractions.length >= 2 || attractions.length >= 3;
      if (shouldAddLunch) {
        stops.push(buildMealStop(lunchAnchor, day, "lunch", options, totalFoodByn));
      }

      const finalAnchor = dayAttractions[dayAttractions.length - 1]!;
      if (day < tripDays) {
        stops.push(buildMealStop(finalAnchor, day, "dinner", options, totalFoodByn));
      }
    }

    if (dayAttractions.length === 0) {
      stops.push(buildFreeDayStop(anchorForDay(attractions, day), day));
    }

    if (day < maxActiveDay) {
      const accommodationAnchor = anchorForDay(attractions, day);
      const area = areaLabel(accommodationAnchor);
      const count = accommodationByArea.get(area) ?? 0;
      if (count < 2) {
        stops.push(buildAccommodationStop(accommodationAnchor, day, options, totalAccommodationByn));
        accommodationByArea.set(area, count + 1);
      }
    }
  }

  const orderedStops = stops
    .sort((a, b) => a.day - b.day || timeMinutes(a.time) - timeMinutes(b.time) || a.id.localeCompare(b.id))
    .map((stop, position) => ({
      ...stop,
      position,
      showStart: position === 0,
    }));

  const defaultLegMode = preferredTransportToLegMode(options.preferredTransport);

  const legs = orderedStops.slice(0, -1).map((stop, index) => {
    const next = orderedStops[index + 1]!;
    const km = distanceKm(stop, next);
    const canWalk =
      stop.type !== "free-day" &&
      next.type !== "free-day" &&
      km > 0 &&
      km <= WALKABLE_LEG_KM;
    const mode: PlannedRouteLegMode = canWalk ? "walk" : defaultLegMode;
    const walkMinutes = Math.max(2, Math.round((km / 4.8) * 60));
    const distance = km > 0 ? (km < 1 ? `${Math.round(km * 1000)} м` : `${km.toFixed(1)} км`) : "-";
    return {
      id: `leg-${stop.id}-${next.id}`,
      fromStopId: stop.id,
      toStopId: next.id,
      mode,
      duration:
        mode === "walk"
          ? `≈${walkMinutes} мин`
          : mode === "drive"
            ? (stop.day === next.day ? "≈30–90 мин" : "следующий день")
            : "—",
      distance: mode === "walk" ? distance : "-",
      via: null,
    };
  });

  return { stops: orderedStops, legs };
}
