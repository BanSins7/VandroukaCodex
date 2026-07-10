import type { ChatAttachment, Trip } from "@/store/tripsStore";
import type { AlesyaWidgetKind } from "@/lib/alesyaDialogue";
import { isFoodAlongRouteRequest } from "@/lib/alesyaDialogue";
import { api } from "@/lib/apiClient";
import {
  ALESYA_IMAGES,
  buildQuickPicksCard,
} from "@/lib/alesyaCardAssets";
import type { ApiRoutePlace } from "@/lib/catalogLocations";
import { apiRoutePlaceToCatalog, catalogDisplayName } from "@/lib/catalogLocations";
import { resolveCatalogImageSrc } from "@/lib/catalogPhoto";
import i18n from "@/i18n/config";
import { estimateAlesyaTripBudget } from "@/lib/alesyaBudgetGuard";
import { detectAlesyaLanguage, localizeAlesyaLabel } from "@/lib/alesyaLocalization";
import { collectAlesyaRouteStops, fetchLiveServices, yandexServiceSearchUrl } from "@/lib/alesyaLiveServices";
import { generateHotelBookingUrl, generateTransportBookingUrl } from "@/lib/bookingUrls";

const t = (key: string, options?: Record<string, unknown>) => i18n.t(key, options);

async function searchCatalog(
  query: string,
  options?: { category?: string; limit?: number }
): Promise<ApiRoutePlace[]> {
  try {
    const params = new URLSearchParams();
    if (query.trim()) params.set("q", query.trim());
    if (options?.category) params.set("category", options.category);
    params.set("limit", String(options?.limit ?? 6));
    const res = await api.get<{ items?: ApiRoutePlace[] }>(
      `/locations/catalog?${params.toString()}`,
      { skipAuth: true }
    );
    return res.items ?? [];
  } catch {
    return [];
  }
}

function tripNights(trip: Trip): number {
  const start = trip.startDate ?? trip.creationState?.travelDates?.departureDate;
  const end = trip.endDate ?? trip.creationState?.travelDates?.returnDate;
  if (!start || !end) return 3;
  const ms = new Date(end).getTime() - new Date(start).getTime();
  if (!Number.isFinite(ms) || ms <= 0) return 3;
  return Math.max(1, Math.round(ms / (1000 * 60 * 60 * 24)));
}

function tripCityQuery(trip: Trip): string {
  return (
    trip.route?.destination ??
    trip.creationState?.departureLocation?.label ??
    trip.route?.points?.[0]?.name ??
    "Минск"
  );
}

function memberCount(trip: Trip): number {
  return Math.max(trip.members?.length ?? 0, trip.participantIds?.length ?? 0, 1);
}

function normalizeText(value: string | null | undefined): string {
  return (value ?? "").toLowerCase().replace(/ё/g, "е");
}

function isAccommodationPlace(place: ApiRoutePlace): boolean {
  const blob = normalizeText(
    [
      place.name,
      place.displayName,
      place.nameRu,
      place.nameEn,
      place.description,
      place.sourceCategory,
      place.category,
    ]
      .filter(Boolean)
      .join(" ")
  );

  return /(отел|гостиниц|хостел|hostel|hotel|проживан|ночев|агроусадьб|farmstay|санатор|апартамент)/i.test(blob);
}

function parseBynAmount(value: string | null | undefined): number | null {
  if (!value) return null;
  const normalized = value.replace(/\s+/g, " ").replace(",", ".");
  const match = normalized.match(/(\d+(?:\.\d+)?)/);
  if (!match) return null;
  const amount = Number(match[1]);
  return Number.isFinite(amount) ? amount : null;
}

function requestedNightLimit(question: string): number | null {
  const q = question.toLowerCase().replace(",", ".");
  const explicit = q.match(/(?:до|не дороже|max|максимум)\s*(\d+(?:\.\d+)?)\s*(byn|бын|руб|р|₽|eur|€|usd|\$)?/i);
  if (!explicit) return null;
  const amount = Number(explicit[1]);
  if (!Number.isFinite(amount) || amount <= 0) return null;
  const currency = explicit[2]?.toLowerCase();
  if (currency === "eur" || currency === "€") return Math.round(amount * 3.6);
  if (currency === "usd" || currency === "$") return Math.round(amount * 3.25);
  return amount;
}

function tripStayNightLimit(trip: Trip, nights: number, people: number): number | null {
  const total = trip.creationState?.budgetAmount ?? trip.totalBudget ?? 0;
  if (!total || total <= 0) return null;
  const stayShare = trip.creationState?.budgetAllocation?.stay ?? 35;
  const currency = trip.creationState?.budgetCurrency ?? trip.currency ?? "BYN";
  const totalByn = currency === "EUR" ? total * 3.6 : currency === "USD" ? total * 3.25 : total;
  return Math.max(1, Math.floor((totalByn * (stayShare / 100)) / Math.max(1, nights) / Math.max(1, people)));
}

function hotelPriceLabel(place: ApiRoutePlace): string {
  const price = place.price?.trim();
  if (price && !/уточ/i.test(price)) return price;
  return t("aiCards.priceOnRequest");
}

function collectRouteStopNames(trip: Trip): string[] {
  const names: string[] = [];
  for (const p of trip.route?.points ?? []) {
    if (p.name?.trim()) names.push(p.name.trim());
  }
  for (const p of trip.routePoints ?? []) {
    if (p.name?.trim() && !names.includes(p.name.trim())) names.push(p.name.trim());
  }
  return names.slice(0, 8);
}

function serviceKindFromQuestion(question: string): "hotel" | "restaurant" | "cafe" | "gas" | "pharmacy" | "transport" | "service" {
  const q = question.toLowerCase();
  if (/отел|hotel|гостиниц|жиль|ночев|проживан|хостел|hostel/.test(q)) return "hotel";
  if (/азс|заправ|топлив|fuel|gas/.test(q)) return "gas";
  if (/аптек|pharmacy/.test(q)) return "pharmacy";
  if (/поезд|автобус|расписан|билет|транспорт|transport/.test(q)) return "transport";
  if (/кафе|кофе|cafe/.test(q)) return "cafe";
  if (/ресторан|еда|питан|диет|аллерг|обед|ужин|food|diet|dietary|allerg|restaurant/.test(q)) return "restaurant";
  return "service";
}

function liveQueryFor(kind: ReturnType<typeof serviceKindFromQuestion>, stopNames: string[]): string {
  const route = stopNames.length ? `по маршруту ${stopNames.join(" → ")}` : "в Беларуси";
  switch (kind) {
    case "hotel":
      return `отели гостиницы проживание ${route}`;
    case "gas":
      return `АЗС заправки ${route}`;
    case "pharmacy":
      return `аптеки ${route}`;
    case "transport":
      return `поезд автобус расписание билеты ${route}`;
    case "cafe":
      return `кафе ${route}`;
    case "restaurant":
      return `рестораны кафе ${route}`;
    default:
      return `сервисы рядом ${route}`;
  }
}

export interface FoodAlongRouteResult {
  attachment: ChatAttachment | null;
  catalogBrief: string;
}

/** Real food stops from catalog near each route point — for LLM + widget */
export async function buildFoodAlongRoute(
  trip: Trip,
  question: string,
  locale = "ru"
): Promise<FoodAlongRouteResult> {
  const stops = collectRouteStopNames(trip);
  if (!stops.length) {
    return { attachment: null, catalogBrief: "" };
  }

  const language = detectAlesyaLanguage(question, locale);
  const live = await fetchLiveServices({ kind: "restaurant", trip, question, limit: 6 });
  if (live.length) {
    return {
      attachment: {
        type: "activity-grid",
        title: t("aiCards.foodAlongRoute"),
        items: live.slice(0, 6).map((item, index) => ({
          id: `live-food-${index}`,
          title: item.title,
            image: undefined,
          duration: localizeAlesyaLabel("routeEstimate", language),
          price: "цены уточнить",
          tag: localizeAlesyaLabel("liveSearch", language),
          url: item.url ?? yandexServiceSearchUrl(trip, item.query),
          source: item.source,
        })),
      },
      catalogBrief: `Живые варианты еды по маршруту:\n${live.map((item) => `• ${item.title}: ${item.url ?? item.query}`).join("\n")}`,
    };
  }

  const lines: string[] = [];
  const items: Array<{
    id: string;
    title: string;
    image: string;
    duration: string;
    price: string;
    tag?: string;
  }> = [];

  for (const stop of stops) {
    const foods = await searchCatalog(`${stop} ресторан кафе`, { category: "food", limit: 3 });
    const pick = foods[0];
    if (!pick) continue;

    const cat = apiRoutePlaceToCatalog(pick);
    const foodName = catalogDisplayName(cat, locale);
    lines.push(`• После «${stop}»: ${foodName}${pick.city ? ` (${pick.city})` : ""}`);
    items.push({
      id: `${stop}-${pick.id}`,
      title: `${stop} → ${foodName}`,
      image: resolveCatalogImageSrc(cat) || ALESYA_IMAGES.draniki,
      duration: pick.duration || "1–1.5 ч",
      price: pick.price || (pick.entryFee ? `${pick.entryFee} BYN` : "уточните"),
      tag: t("tripWorkspace.budget.categories.food"),
    });
  }

  if (!items.length) {
    return {
      attachment: null,
      catalogBrief:
        "В каталоге Vandrouka нет подтверждённых ресторанов у этих остановок. Не придумывай названия заведений.",
    };
  }

  return {
    attachment: {
      type: "activity-grid",
      title: t("aiCards.foodAlongRoute"),
      items: items.slice(0, 6),
    },
    catalogBrief: `Рестораны из каталога Vandrouka (называй ТОЛЬКО их):\n${lines.join("\n")}`,
  };
}

export async function buildDynamicWidgetAttachment(
  kind: AlesyaWidgetKind,
  trip: Trip,
  question: string,
  locale = "ru"
): Promise<ChatAttachment> {
  const city = tripCityQuery(trip);
  const nights = tripNights(trip);
  const people = memberCount(trip);
  const budget = estimateAlesyaTripBudget(trip);
  const language = detectAlesyaLanguage(question, locale);
  const routeStops = collectAlesyaRouteStops(trip).map((stop) => stop.name);

  switch (kind) {
    case "hotel-vote": {
      const liveHotels = await fetchLiveServices({ kind: "hotel", trip, question, limit: 6 });
      if (budget.totalBudgetByn === 0) {
        return {
          type: "activity-grid",
          title: t("aiCards.zeroBudgetNoStay"),
          items: [
            {
              id: "zero-budget-walks",
              title: t("aiCards.freeWalkInsteadOfStay"),
              image: ALESYA_IMAGES.minsk,
              duration: t("aiCards.days", { count: 1 }),
              price: "0 BYN",
              tag: localizeAlesyaLabel("budgetWarning", language),
              url: yandexServiceSearchUrl(trip, `бесплатная прогулка ${city} Беларусь`, "pd"),
              source: "Yandex",
            },
          ],
        };
      }
      if (liveHotels.length) {
        return {
          type: "hotel-vote",
          hotels: liveHotels.slice(0, 3).map((item, i) => ({
            id: `live-hotel-${i}`,
            name: item.title,
            stars: 0,
            rating: undefined,
            nights,
            price: "цены проверить",
            badge: i === 0 ? localizeAlesyaLabel("hotelSource", language) : undefined,
            image: undefined,
            location: routeStops[0] ?? city,
            url: item.url ?? yandexServiceSearchUrl(trip, item.query),
            source: item.source,
          })),
        };
      }
      const rawPlaces = [
        ...(await searchCatalog(`${city} отель гостиница проживание ${question}`, { limit: 8 })),
        ...(await searchCatalog(`${city} агроусадьба санаторий проживание`, { limit: 8 })),
      ];
      const seen = new Set<string>();
      const nightLimit = requestedNightLimit(question) ?? tripStayNightLimit(trip, nights, people);
      const stayPlaces = rawPlaces
        .filter((p) => {
          if (seen.has(p.id) || !isAccommodationPlace(p)) return false;
          seen.add(p.id);
          const price = parseBynAmount(p.price);
          return !nightLimit || price === null || price <= nightLimit;
        })
        .slice(0, 4);

      if (stayPlaces.length >= 1) {
        return {
          type: "hotel-vote",
          hotels: stayPlaces.slice(0, 3).map((p, i) => {
            const cat = apiRoutePlaceToCatalog(p);
            return {
              id: p.id,
              name: catalogDisplayName(cat, locale),
              stars: p.rating >= 4.5 ? 5 : 4,
              rating: p.rating,
              nights,
              price: hotelPriceLabel(p),
              badge: i === 0 ? t("aiCards.fromCatalog") : undefined,
              image: resolveCatalogImageSrc(cat) || ALESYA_IMAGES.hotel,
              location: p.city ?? city,
              url: generateHotelBookingUrl({
                city: p.city ?? city,
                checkIn: trip.startDate ?? trip.creationState?.travelDates?.departureDate,
                checkOut: trip.endDate ?? trip.creationState?.travelDates?.returnDate,
                guests: people,
                rooms: Math.max(1, Math.ceil(people / 2)),
              }) ?? undefined,
              source: "Booking.com",
            };
          }),
        };
      }
      return {
        type: "activity-grid",
        title: nightLimit
          ? t("aiCards.accommodationUnder", { amount: Math.round(nightLimit) })
          : t("aiCards.accommodationCatalog"),
        items: [],
      };
    }

    case "restaurant-pick": {
      const kind = serviceKindFromQuestion(question);
      const live = await fetchLiveServices({ kind, trip, question, limit: 6 });
      if (live.length) {
        const query = liveQueryFor(kind, routeStops);
        if (kind === "restaurant" || kind === "cafe") {
          return {
            type: "restaurant-pick",
            restaurants: live.slice(0, 3).map((item, i) => ({
              id: `live-restaurant-${i}`,
              name: item.title,
              cuisine: kind === "cafe" ? "Кафе" : "Еда по маршруту",
              price: "цены уточнить",
              rating: 0,
              image: undefined,
              tag: localizeAlesyaLabel("liveSearch", language),
              url: item.url ?? yandexServiceSearchUrl(trip, query),
              source: item.source,
            })),
          };
        }

        return {
          type: "activity-grid",
          title: kind === "gas" ? "АЗС по маршруту" : kind === "pharmacy" ? "Сервисы по маршруту" : "Сервисы по маршруту",
          items: live.slice(0, 6).map((item, i) => ({
            id: `live-service-${i}`,
            title: item.title,
            image: undefined,
            duration: localizeAlesyaLabel("routeEstimate", language),
            price: "актуально в источнике",
            tag: localizeAlesyaLabel("liveSearch", language),
            url: item.url ?? yandexServiceSearchUrl(trip, item.query),
            source: item.source,
          })),
        };
      }

      if (isFoodAlongRouteRequest(question) || collectRouteStopNames(trip).length >= 2) {
        const along = await buildFoodAlongRoute(trip, question, locale);
        if (along.attachment) return along.attachment;
      }

      const stops = collectRouteStopNames(trip);
      const searchBase = stops[0] ?? city;
      const places = await searchCatalog(`${searchBase} ресторан кафе`, {
        category: "food",
        limit: 5,
      });
      if (places.length >= 1) {
        return {
          type: "restaurant-pick",
          restaurants: places.slice(0, 3).map((p, i) => {
            const cat = apiRoutePlaceToCatalog(p);
            return {
              id: p.id,
              name: catalogDisplayName(cat, locale),
              cuisine: p.sourceCategory ?? p.category,
              price: p.price || "$$",
              rating: p.rating,
              image: resolveCatalogImageSrc(cat) || ALESYA_IMAGES.draniki,
              tag: i === 0 ? t("aiCards.topPick") : undefined,
            };
          }),
        };
      }
      // No mock restaurants — honest empty state via activity grid title
      return {
        type: "activity-grid",
        title: t("aiCards.restaurantsCatalog"),
        items: [],
      };
    }

    case "activity-grid": {
      const kind = serviceKindFromQuestion(question);
      if (kind !== "service") {
        const live = await fetchLiveServices({ kind, trip, question, limit: 6 });
        if (live.length) {
          const query = liveQueryFor(kind, routeStops);
          return {
            type: "activity-grid",
            title: kind === "gas" ? "АЗС по маршруту" : "Актуальные варианты по маршруту",
            items: live.slice(0, 4).map((item, i) => ({
              id: `live-activity-${i}`,
              title: item.title,
              image: undefined,
              duration: localizeAlesyaLabel("routeEstimate", language),
              price: "проверьте в источнике",
              tag: localizeAlesyaLabel("liveSearch", language),
              url: item.url ?? yandexServiceSearchUrl(trip, query),
              source: item.source,
            })),
          };
        }
      }
      const goal = trip.creationState?.selectedTripGoal ?? "culture";
      const category =
        goal === "nature" ? "nature" : goal === "gastro" ? "food" : "culture";
      const places = await searchCatalog(`${city} ${question}`, { category, limit: 6 });
      if (places.length >= 2) {
        return {
          type: "activity-grid",
          title: t("aiCards.tripIdeas"),
          items: places.slice(0, 4).map((p) => {
            const cat = apiRoutePlaceToCatalog(p);
            return {
              id: p.id,
              title: catalogDisplayName(cat, locale),
              image: resolveCatalogImageSrc(cat) || ALESYA_IMAGES.castle,
              duration: p.duration || "2–3 ч",
              price: p.price || (p.entryFee ? `${p.entryFee} BYN` : "Бесплатно"),
              tag: p.category,
            };
          }),
        };
      }
      return { type: "activity-grid", title: t("aiCards.tripIdeas"), items: [] };
    }

    case "budget-split": {
      const total = budget.totalBudgetByn;
      const currency = "BYN";
      const alloc = trip.creationState?.budgetAllocation;
      const effectiveTotal = total;

      const shares = alloc
        ? [
            { id: "b1", label: t("tripWorkspace.budget.categories.transport"), share: alloc.transport },
            { id: "b2", label: t("tripWorkspace.budget.categories.accommodation"), share: alloc.stay },
            { id: "b3", label: t("tripWorkspace.budget.categories.food"), share: alloc.food },
            { id: "b4", label: t("tripWorkspace.budget.categories.activities"), share: alloc.fun },
          ]
        : [
            { id: "b1", label: t("tripWorkspace.budget.categories.accommodation"), share: 40 },
            { id: "b2", label: t("tripWorkspace.budget.categories.transport"), share: 20 },
            { id: "b3", label: t("tripWorkspace.budget.categories.food"), share: 25 },
            { id: "b4", label: t("aiCards.excursions"), share: 15 },
          ];

      return {
        type: "budget-split",
        currency,
        total: `${effectiveTotal.toLocaleString(locale)} ${currency}`,
        lines: shares.map((s) => {
          const amount = Math.round((effectiveTotal * s.share) / 100);
          return {
            id: s.id,
            label: s.label,
            amount: `${amount.toLocaleString(locale)} ${currency}`,
            share: `${s.share}%`,
          };
        }),
        perPerson: t("aiCards.perPerson", { amount: `${Math.round(effectiveTotal / people).toLocaleString(locale)} ${currency}` }),
      };
    }

    case "transport": {
      const from = trip.creationState?.departureLocation?.label ?? "Минск";
      const to = trip.route?.points?.[0]?.name ?? trip.routePoints?.[0]?.name ?? trip.route?.destination ?? "Минск";
      const live = await fetchLiveServices({ kind: "transport", trip, question, limit: 4 });
      if (live.length) {
        return {
          type: "transport",
          options: live.slice(0, 3).map((item, i) => ({
            id: `live-transport-${i}`,
            mode: item.title,
            from,
            to,
            duration: localizeAlesyaLabel("routeEstimate", language),
            price: "проверьте расписание",
            image: ALESYA_IMAGES.train,
            url: item.url ?? yandexServiceSearchUrl(trip, item.query, "mt"),
            source: item.source,
          })),
        };
      }
      const preferred = String(trip.creationState?.transport?.preferredTransport ?? "mixed").toLowerCase();
      const crossBorder = !/беларус|belarus|минск|брест|гродно|витебск|гомель|могил/i.test(from);
      const modes = preferred === "car"
        ? []
        : preferred === "mixed"
          ? ([...(crossBorder ? ["flight"] : []), "train", "bus"] as const)
          : ([preferred] as const).filter((mode): mode is "flight" | "train" | "bus" => mode === "flight" || mode === "train" || mode === "bus");
      const links = modes.map((mode) => ({
        mode,
        url: generateTransportBookingUrl({
          mode,
          from,
          to,
          departDate: trip.startDate ?? trip.creationState?.travelDates?.departureDate,
          returnDate: trip.endDate ?? trip.creationState?.travelDates?.returnDate,
          passengers: people,
        }),
      })).filter((item): item is { mode: "flight" | "train" | "bus"; url: string } => Boolean(item.url));
      if (links.length) {
        return {
          type: "transport",
          options: links.map((item) => ({
              id: `booking-${item.mode}`,
              mode: item.mode,
              from,
              to,
              duration: localizeAlesyaLabel("routeEstimate", language),
              price: "проверьте расписание и цену",
              image: ALESYA_IMAGES.train,
              url: item.url,
              source: item.mode === "bus" ? "Яндекс Расписания" : "Яндекс Путешествия",
          })),
        };
      }
      return {
        type: "activity-grid",
        title: preferred === "car" ? "Маршрут на автомобиле" : "Транспорт требует уточнения",
        items: preferred === "car" ? [{
          id: "car-route",
          title: `${from} → ${to}`,
          duration: localizeAlesyaLabel("routeEstimate", language),
          price: "топливо рассчитывается по полному маршруту",
          url: yandexServiceSearchUrl(trip, "АЗС по маршруту", "auto"),
          source: "Яндекс Карты",
        }] : [],
      };
    }

    case "quick-picks":
      return buildQuickPicksCard();

    default:
      return buildQuickPicksCard();
  }
}
