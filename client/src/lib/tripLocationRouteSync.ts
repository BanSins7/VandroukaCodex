import type { CatalogLocation } from "@/types/tripLocationsCatalog";
import type { RouteLeg, RouteStop, RouteStopCost } from "@/types/tripRoute";
import type { TripBudgetAllocation } from "@/types/tripCreationState";
import { saveTripRoute } from "@/hooks/useTripWorkspaceSections";
import { catalogDisplayName } from "@/lib/catalogLocations";
import { resolveCatalogImageSrc } from "@/lib/catalogPhoto";
import { convertCurrency } from "@/lib/currencyRates";
import { scheduleRouteSlots } from "@/lib/tripTravelDates";
import { preferredTransportToLegMode } from "@/lib/routeLegRouting";
import { haversineKm } from "@/lib/routeGeo";
import { estimateTransportMetrics } from "@/lib/transportEstimator";
import type { RouteLegMode } from "@/types/tripRoute";

export type RoutePlaceInput = {
  id: string;
  name: string;
  description: string;
  coordinates: [number, number];
  image?: string;
  city?: string;
  region?: string;
  type?: "attraction" | "accommodation" | "restaurant";
  /**
   * For service places (lodging/food), the id of the route attraction the
   * service stop is anchored to. Used by `buildRoutePlanFromPlaces` to place
   * service stops on the same trip day as their anchor attraction instead of
   * distributing them by array index.
   */
  anchorId?: string;
};

export type RouteEnhancementOptions = {
  tripDays?: number;
  travelerCount?: number;
  budgetAmount?: number;
  budgetCurrency?: string;
  budgetAllocation?: TripBudgetAllocation;
  budgetMode?: "use-budget" | "no-limit";
  startDate?: string;
  endDate?: string;
  preferredTransport?: string | null;
  locale?: string;
  /** Disable synthetic food/lodging search markers on selection-only surfaces. */
  includeServicePlaceholders?: boolean;
};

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

function areaLabel(place: RoutePlaceInput | RouteStop): string {
  const name = place.name?.trim() ?? "";
  const invalidName = /нет названия|без названия|no name|untitled|unknown/i.test(name);
  return place.city?.trim() || place.region?.trim() || (!invalidName ? name : "") || "this route area";
}

type ServiceCopyLocale = "ru" | "be" | "en" | "zh";

const SERVICE_COPY = {
  ru: {
    accommodation: (area: string) => `Проживание рядом: ${area}`,
    lunch: (area: string) => `Обед рядом: ${area}`,
    dinner: (area: string) => `Ужин рядом: ${area}`,
    accommodationDescription: (area: string, range: string) => `Выберите вариант проживания рядом с ${area}. Отель и цена бронирования пока не подтверждены. Ориентировочный диапазон: ${range}.`,
    mealDescription: (area: string, range: string) => `Выберите место для еды рядом с ${area}. Ресторан и цены меню пока не подтверждены. Ориентировочный диапазон: ${range}.`,
  },
  be: {
    accommodation: (area: string) => `Начлег побач: ${area}`,
    lunch: (area: string) => `Абед побач: ${area}`,
    dinner: (area: string) => `Вячэра побач: ${area}`,
    accommodationDescription: (area: string, range: string) => `Выберыце варыянт начлегу побач з ${area}. Гатэль і кошт браніравання пакуль не пацверджаны. Прыкладны дыяпазон: ${range}.`,
    mealDescription: (area: string, range: string) => `Выберыце месца для ежы побач з ${area}. Рэстаран і цэны меню пакуль не пацверджаны. Прыкладны дыяпазон: ${range}.`,
  },
  en: {
    accommodation: (area: string) => `Accommodation near ${area}`,
    lunch: (area: string) => `Lunch near ${area}`,
    dinner: (area: string) => `Dinner near ${area}`,
    accommodationDescription: (area: string, range: string) => `Choose accommodation near ${area}. The hotel and booking price are not confirmed yet. Estimated range: ${range}.`,
    mealDescription: (area: string, range: string) => `Choose a place to eat near ${area}. The venue and menu prices are not confirmed yet. Estimated range: ${range}.`,
  },
  zh: {
    accommodation: (area: string) => `${area}附近住宿`,
    lunch: (area: string) => `${area}附近午餐`,
    dinner: (area: string) => `${area}附近晚餐`,
    accommodationDescription: (area: string, range: string) => `请选择${area}附近的住宿。酒店和预订价格尚未确认。预计范围：${range}。`,
    mealDescription: (area: string, range: string) => `请选择${area}附近的用餐地点。餐厅和菜单价格尚未确认。预计范围：${range}。`,
  },
} as const;

function serviceLocale(locale?: string): ServiceCopyLocale {
  const short = locale?.toLowerCase().split("-")[0];
  return short === "be" || short === "en" || short === "zh" ? short : "ru";
}

function serviceStopName(kind: "accommodation" | "lunch" | "dinner", area: string, day: number, locale?: string): string {
  const safeArea = area.trim() || `day ${day}`;
  return SERVICE_COPY[serviceLocale(locale)][kind](safeArea);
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

/** Keep generic service-search markers near an anchor, never directly on it. */
function nearbyServiceCoordinates(
  coordinates: [number, number],
  day: number,
  kind: "accommodation" | "lunch" | "dinner",
): [number, number] {
  const angle = (day * 137 + (kind === "accommodation" ? 20 : kind === "lunch" ? 140 : 260)) * Math.PI / 180;
  const radius = kind === "accommodation" ? 0.007 : 0.0045;
  return [
    coordinates[0] + Math.sin(angle) * radius,
    coordinates[1] + Math.cos(angle) * radius,
  ];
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

function estimateAccommodationNight(travelerCount: number, budgetCapByn = 0): RouteStopCost {
  const rooms = Math.max(1, Math.ceil(travelerCount / 2));
  const fallbackAmount = rooms * ACCOMMODATION_ROOM_NIGHT_BYN;
  const fallbackMin = Math.min(rooms * ACCOMMODATION_ROOM_NIGHT_MIN_BYN, travelerCount * HOSTEL_BED_NIGHT_BYN);
  const fallbackMax = rooms * ACCOMMODATION_ROOM_NIGHT_MAX_BYN;
  const amount = budgetCapByn > 0 ? Math.max(1, Math.min(fallbackAmount, Math.floor(budgetCapByn))) : fallbackAmount;
  const minAmount = budgetCapByn > 0 ? Math.max(1, Math.min(fallbackMin, amount)) : fallbackMin;
  const maxAmount = budgetCapByn > 0 ? Math.max(amount, Math.min(fallbackMax, Math.floor(budgetCapByn))) : fallbackMax;
  return {
    amount,
    minAmount,
    maxAmount,
    currency: FALLBACK_CURRENCY,
    estimated: true,
    source: "configured-fallback",
  };
}

function estimateMeal(type: "lunch" | "dinner", travelerCount: number, budgetCapByn = 0): RouteStopCost {
  const perPerson = type === "lunch" ? LUNCH_PER_PERSON_BYN : DINNER_PER_PERSON_BYN;
  const fallbackAmount = travelerCount * perPerson;
  const amount = budgetCapByn > 0 ? Math.max(1, Math.min(fallbackAmount, Math.floor(budgetCapByn))) : fallbackAmount;
  const minAmount = budgetCapByn > 0 ? Math.max(1, Math.min(Math.round(fallbackAmount * 0.7), amount)) : Math.round(fallbackAmount * 0.7);
  const maxAmount = budgetCapByn > 0 ? Math.max(amount, Math.min(Math.round(fallbackAmount * 1.5), Math.floor(budgetCapByn))) : Math.round(fallbackAmount * 1.5);
  return {
    amount,
    minAmount,
    maxAmount,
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

function accommodationDescription(area: string, cost: RouteStopCost, budgetTooLow: boolean, locale?: string): string {
  const lang = serviceLocale(locale);
  const base = SERVICE_COPY[lang].accommodationDescription(area, buildCostRange(cost));
  if (!budgetTooLow) return base;
  return `${base} ${lang === "ru" ? "Бюджета на проживание недостаточно — рассмотрите хостел, более короткую поездку или увеличение бюджета." : lang === "be" ? "Бюджэту на начлег недастаткова — разгледзьце хостэл, карацейшую паездку або павелічэнне бюджэту." : lang === "zh" ? "住宿预算不足，请考虑青旅、缩短行程或提高预算。" : "The accommodation budget is too low; consider a hostel, a shorter trip, or a higher budget."}`;
}

function mealDescription(area: string, cost: RouteStopCost, budgetTooLow: boolean, locale?: string): string {
  const lang = serviceLocale(locale);
  const base = SERVICE_COPY[lang].mealDescription(area, buildCostRange(cost));
  if (!budgetTooLow) return base;
  return `${base} ${lang === "ru" ? "Бюджет на питание ограничен — выберите более доступный вариант или скорректируйте план." : lang === "be" ? "Бюджэт на харчаванне абмежаваны — выберыце больш даступны варыянт або скарэктуйце план." : lang === "zh" ? "餐饮预算有限，请选择更实惠的选项或调整计划。" : "The food budget is tight; choose a cheaper option or adjust the plan."}`;
}

function attractionStop(place: RoutePlaceInput, index: number, slot: { day: number; time: string; visitMinutes: number }): RouteStop {
  return {
    id: place.id,
    type: "attraction",
    placeId: place.id,
    day: slot.day,
    time: slot.time,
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
    estimatedDurationMinutes: slot.visitMinutes,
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
  totalAccommodationByn: number,
  perNightBudgetByn = 0
): RouteStop {
  const travelers = normalizeCount(options.travelerCount);
  const rooms = Math.max(1, Math.ceil(travelers / 2));
  const area = areaLabel(anchor);
  const cost = estimateAccommodationNight(travelers, perNightBudgetByn);
  const stayLimit = allocatedLimitByn("stay", options);
  const budgetTooLow = stayLimit > 0 && totalAccommodationByn > stayLimit;
  const params = new URLSearchParams({
    text: `отели гостиницы ${area} Беларусь ${travelers} гостей`,
  });
  if (options.startDate) params.set("checkin", options.startDate);
  if (options.endDate) params.set("checkout", options.endDate);
  if (rooms > 1) params.set("rooms", String(rooms));
  const actionUrl = `https://yandex.ru/maps/?${params.toString()}`;

  return {
    id: `accommodation-day-${day}-${slugPart(area)}`,
    type: "accommodation",
    day,
    time: "21:00",
    name: serviceStopName("accommodation", area, day, options.locale),
    description: accommodationDescription(area, cost, budgetTooLow, options.locale),
    coordinates: nearbyServiceCoordinates(anchor.coordinates, day, "accommodation"),
    tags: [
      {
        id: "accommodation",
        labelKey: "tripWorkspace.route.tags.accommodation",
        tone: budgetTooLow ? "warning" : "brand",
      },
      {
        id: "requires-user-choice",
        labelKey: "tripWorkspace.route.tags.requiresUserChoice",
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
  totalFoodByn: number,
  perMealBudgetByn = 0
): RouteStop {
  const travelers = normalizeCount(options.travelerCount);
  const area = areaLabel(anchor);
  const cost = estimateMeal(type, travelers, perMealBudgetByn);
  const foodLimit = allocatedLimitByn("food", options);
  const budgetTooLow = foodLimit > 0 && totalFoodByn > foodLimit;

  return {
    id: `${type}-day-${day}-${slugPart(area)}`,
    type: "restaurant",
    day,
    time: type === "lunch" ? "13:00" : "18:30",
    name: serviceStopName(type, area, day, options.locale),
    description: mealDescription(area, cost, budgetTooLow, options.locale),
    coordinates: nearbyServiceCoordinates(anchor.coordinates, day, type),
    tags: [
      {
        id: type,
        labelKey: `tripWorkspace.route.tags.${type}Nearby`,
        tone: budgetTooLow ? "warning" : "neutral",
      },
      {
        id: "requires-user-choice",
        labelKey: "tripWorkspace.route.tags.requiresUserChoice",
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
  const attractionPlaces = places.filter((place) => !place.type || place.type === "attraction");
  const servicePlaces = places.filter((place) => place.type === "accommodation" || place.type === "restaurant");
  const strictBudget = options.budgetMode === "use-budget";
  const allowStay = !strictBudget || allocatedLimitByn("stay", options) > 0;
  const allowFood = !strictBudget || allocatedLimitByn("food", options) > 0;
  const defaultLegMode = preferredTransportToLegMode(options.preferredTransport);
  const slots = scheduleRouteSlots(
    attractionPlaces.map((place) => ({ coordinates: place.coordinates, durationMinutes: 120 })),
    resolvedTripDays,
    defaultLegMode
  );
  const attractions = attractionPlaces.map((place, index) => attractionStop(place, index, slots[index]!));
  if (attractions.length === 0) return { stops: [], legs: [] };

  const activeDays = Array.from(new Set(attractions.map((stop) => stop.day))).sort((a, b) => a - b);
  const activeDaySet = new Set(activeDays);
  const nights = Math.max(0, activeDays.length - 1);
  const totalAccommodationByn = nights * estimateAccommodationNight(travelers).amount;
  const mealSlots = countMealSlots(attractions, resolvedTripDays);
  const totalMealSlots = mealSlots.lunchCount + mealSlots.dinnerCount;
  const totalFoodByn =
    mealSlots.lunchCount * estimateMeal("lunch", travelers).amount +
    mealSlots.dinnerCount * estimateMeal("dinner", travelers).amount;
  const stayLimitByn = allocatedLimitByn("stay", options);
  const foodLimitByn = allocatedLimitByn("food", options);
  const perNightBudgetByn = stayLimitByn > 0 && nights > 0 ? stayLimitByn / nights : 0;
  const perMealBudgetByn = foodLimitByn > 0 && totalMealSlots > 0 ? foodLimitByn / totalMealSlots : 0;

  const stops: RouteStop[] = [];
  const allowedServicePlaces = servicePlaces.filter((place) =>
    place.type === "accommodation" ? allowStay : allowFood
  );

  // ── Day assignment: anchor each service place to its attraction's day.
  // When `anchorId` is provided, we use the day of the attraction whose `id`
  // matches the anchor; otherwise fall back to spreading across days as
  // before. The anchor-aware path is critical so real (catalog/OSM) service
  // places land on the same day as the tour point they were picked against,
  // not by array index.
  const attractionDayById = new Map(attractions.map((stop) => [stop.placeId ?? stop.id, stop.day]));
  const verifiedServiceStops: RouteStop[] = allowedServicePlaces.map((place, index) => {
    const anchorDay = place.anchorId
      ? attractionDayById.get(place.anchorId)
      : undefined;
    const day =
      anchorDay ??
      Math.min(resolvedTripDays, Math.floor((index * resolvedTripDays) / Math.max(1, allowedServicePlaces.length)) + 1);
    const type = place.type === "accommodation" ? "accommodation" : "restaurant";
    return {
      id: place.id,
      placeId: place.id,
      anchorId: place.anchorId,
      type,
      day,
      time: type === "accommodation" ? "21:00" : "13:00",
      name: place.name,
      description: place.description,
      coordinates: place.coordinates,
      image: place.image,
      tags: [],
      city: place.city,
      region: place.region,
      source: "site-places",
      requiresUserChoice: false,
    };
  });

  // Track which place.id was already used so duplicates (two attractions
  // anchored to the same OSM polling result, for example) are collapsed.
  const usedServiceIds = new Set<string>();

  for (let day = 1; day <= resolvedTripDays; day += 1) {
    const dayAttractions = attractions.filter((stop) => stop.day === day);
    stops.push(...dayAttractions);

    const dayServices = verifiedServiceStops.filter((stop) => stop.day === day);
    const verifiedMealsOnDay = dayServices.filter(
      (stop) => stop.type === "restaurant",
    );
    const verifiedStaysOnDay = dayServices.filter(
      (stop) => stop.type === "accommodation",
    );

    if (dayAttractions.length > 0) {
      // Spec: strictly ONE food place per tour point (no separate dinner slot).
      // Insert a generic "lunch near X" placeholder only when no verified
      // restaurant stop exists for this day; otherwise skip the placeholder
      // entirely so the route shows the real place name only.
      const lunchAnchor =
        dayAttractions[Math.min(1, dayAttractions.length - 1)] ??
        dayAttractions[0]!;
      const shouldAddLunch =
        resolvedTripDays > 1 || dayAttractions.length >= 2 || attractions.length >= 3;
      if (
        options.includeServicePlaceholders === true &&
        allowFood &&
        shouldAddLunch &&
        verifiedMealsOnDay.length === 0
      ) {
        stops.push(buildMealStop(lunchAnchor, day, "lunch", options, totalFoodByn, perMealBudgetByn));
      }
    }

    for (const stop of verifiedMealsOnDay) {
      if (usedServiceIds.has(stop.id)) continue;
      usedServiceIds.add(stop.id);
      stops.push(stop);
    }

    if (
      options.includeServicePlaceholders === true &&
      allowStay &&
      activeDaySet.has(day) &&
      activeDays.some((activeDay) => activeDay > day) &&
      verifiedStaysOnDay.length === 0
    ) {
      stops.push(
        buildAccommodationStop(
          anchorForDay(attractions, day),
          day,
          options,
          totalAccommodationByn,
          perNightBudgetByn,
        ),
      );
    }

    for (const stop of verifiedStaysOnDay) {
      if (stop.day !== day) continue;
      if (usedServiceIds.has(stop.id)) continue;
      usedServiceIds.add(stop.id);
      stops.push(stop);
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
    const km = haversineKm(
      stop.coordinates[0],
      stop.coordinates[1],
      next.coordinates[0],
      next.coordinates[1]
    );
    const canWalk =
      stop.type !== "free-day" &&
      next.type !== "free-day" &&
      Number.isFinite(km) &&
      km > 0 &&
      km <= WALKABLE_LEG_KM;
    const mode: RouteLegMode = canWalk ? "walk" : defaultLegMode;
    const estimate =
      stop.type === "free-day" || next.type === "free-day"
        ? null
        : estimateTransportMetrics(
            { lat: stop.coordinates[0], lon: stop.coordinates[1] },
            { lat: next.coordinates[0], lon: next.coordinates[1] },
            mode
          );
    const formatDuration = (minutes: number) => {
      const total = Math.max(1, Math.round(minutes));
      const hours = Math.floor(total / 60);
      const rest = total % 60;
      if (hours > 0 && rest > 0) return `≈${hours} ч ${rest} мин`;
      if (hours > 0) return `≈${hours} ч`;
      return `≈${rest} мин`;
    };
    const formatDistance = (distanceKm: number) =>
      distanceKm < 1 ? `≈${Math.max(1, Math.round(distanceKm * 1000))} м` : `≈${distanceKm < 10 ? distanceKm.toFixed(1) : Math.round(distanceKm)} км`;
    return {
      id: `leg-${stop.id}-${next.id}`,
      fromStopId: stop.id,
      toStopId: next.id,
      mode,
      duration: estimate ? formatDuration(estimate.durationMinutes) : "—",
      distance: estimate ? formatDistance(estimate.distanceKm) : "—",
      via: estimate?.via,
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
