import type { ChatAttachment } from "@/store/tripsStore";
import i18n from "@/i18n/config";

const t = (key: string, options?: Record<string, unknown>) => i18n.t(key, options);

/** Reliable Unsplash crops for Belarus-travel themed mock cards */
export const ALESYA_IMAGES = {
  castle: "https://images.unsplash.com/photo-1596484552834-6a58f850e651?auto=format&fit=crop&w=960&q=80",
  minsk: "https://images.unsplash.com/photo-1578662996442-48f60103fc96?auto=format&fit=crop&w=960&q=80",
  hotel: "https://images.unsplash.com/photo-1566073771259-6a8506099945?auto=format&fit=crop&w=960&q=80",
  hotelBoutique: "https://images.unsplash.com/photo-1582719478250-c89cae4dc85b?auto=format&fit=crop&w=960&q=80",
  draniki: "https://images.unsplash.com/photo-1544025162-d76694265947?auto=format&fit=crop&w=960&q=80",
  forest: "https://images.unsplash.com/photo-1441974231531-c6227db76b6e?auto=format&fit=crop&w=960&q=80",
  train: "https://images.unsplash.com/photo-1474487548417-781cbdaa8b66?auto=format&fit=crop&w=960&q=80",
  lake: "https://images.unsplash.com/photo-1501785888041-af3ef285b470?auto=format&fit=crop&w=960&q=80",
  museum: "https://images.unsplash.com/photo-1566127444979-b3d3b4d2f42e?auto=format&fit=crop&w=960&q=80",
  brewery: "https://images.unsplash.com/photo-1514933651103-005eec06c04b?auto=format&fit=crop&w=960&q=80",
} as const;

export function buildHotelVoteCard(): ChatAttachment {
  return {
    type: "activity-grid",
    title: t("aiCards.accommodationOptions"),
    items: [],
  };
}

export function buildExcursionCard(): ChatAttachment {
  return {
    type: "excursion",
    title: t("aiCards.mirExcursion"),
    image: ALESYA_IMAGES.castle,
    duration: t("aiCards.halfDay"),
    price: "$45/чел",
    description: t("aiCards.excursionIncluded"),
  };
}

export function buildRestaurantPickCard(): ChatAttachment {
  return {
    type: "restaurant-pick",
    restaurants: [
      {
        id: "r1",
        name: "Kamyanitsa",
        cuisine: t("aiCards.belarusianCuisine"),
        price: "$$",
        rating: 4.8,
        image: ALESYA_IMAGES.draniki,
        tag: t("aiCards.draniki"),
      },
      {
        id: "r2",
        name: "Vasilki",
        cuisine: t("aiCards.traditionalCuisine"),
        price: "$",
        rating: 4.6,
        image: ALESYA_IMAGES.brewery,
        tag: t("aiCards.familyFriendly"),
      },
      {
        id: "r3",
        name: "Grand Café",
        cuisine: t("aiCards.europeanCuisine"),
        price: "$$$",
        rating: 4.7,
        image: ALESYA_IMAGES.minsk,
        tag: t("aiCards.cityCenter"),
      },
    ],
  };
}

export function buildActivityGridCard(): ChatAttachment {
  return {
    type: "activity-grid",
    title: t("aiCards.tomorrowIdeas"),
    items: [
      {
        id: "a1",
        title: t("aiCards.upperTown"),
        image: ALESYA_IMAGES.minsk,
        duration: t("aiCards.hours", { count: 2 }),
        price: "Бесплатно",
        tag: t("aiCards.walk"),
      },
      {
        id: "a2",
        title: t("aiCards.nationalMuseum"),
        image: ALESYA_IMAGES.museum,
        duration: t("aiCards.hours", { count: 3 }),
        price: "$8",
        tag: t("aiCards.culture"),
      },
      {
        id: "a3",
        title: t("aiCards.belovezhskaya"),
        image: ALESYA_IMAGES.forest,
        duration: t("aiCards.days", { count: 1 }),
        price: "$55",
        tag: t("aiCards.nature"),
      },
      {
        id: "a4",
        title: t("aiCards.svityaz"),
        image: ALESYA_IMAGES.lake,
        duration: t("aiCards.halfDay"),
        price: "$35",
        tag: t("aiCards.relax"),
      },
    ],
  };
}

export function buildBudgetSplitCard(): ChatAttachment {
  return {
    type: "budget-split",
    currency: "USD",
    total: "$2 400",
    lines: [
      { id: "b1", label: t("tripWorkspace.budget.categories.accommodation"), amount: "$960", share: "40%" },
      { id: "b2", label: t("tripWorkspace.budget.categories.transport"), amount: "$480", share: "20%" },
      { id: "b3", label: t("tripWorkspace.budget.categories.food"), amount: "$600", share: "25%" },
      { id: "b4", label: t("aiCards.excursions"), amount: "$360", share: "15%" },
    ],
    perPerson: t("aiCards.perPerson", { amount: "$600" }),
  };
}

export function buildTransportCard(): ChatAttachment {
  return {
    type: "transport",
    options: [
      {
        id: "t1",
        mode: "Поезд",
        from: "Минск",
        to: "Мир",
        duration: t("aiCards.trainDuration"),
        price: "$12",
        image: ALESYA_IMAGES.train,
      },
      {
        id: "t2",
        mode: "Минивэн",
        from: "Минск",
        to: "Мир + Несвиж",
        duration: t("aiCards.tourDuration"),
        price: "$45",
        image: ALESYA_IMAGES.castle,
      },
    ],
  };
}

export function buildPlaceSpotlightCard(): ChatAttachment {
  return {
    type: "place-spotlight",
    title: t("aiCards.nesvizhPalace"),
    subtitle: t("aiCards.radziwillPearl"),
    image: ALESYA_IMAGES.castle,
    rating: 4.9,
    tips: [t("aiCards.tipWeekdayMorning"), t("aiCards.tipOnlineTicket"), t("aiCards.tipDranikiCafe")],
    cta: t("planner.addToRoute"),
  };
}

export function buildBookingCard(): ChatAttachment {
  return {
    type: "booking",
    title: t("aiCards.accommodationBooking"),
    status: t("aiCards.pendingConfirmation"),
    date: t("aiCards.datesNotSelected"),
    amount: t("aiCards.priceOnRequest"),
    image: ALESYA_IMAGES.hotel,
  };
}

export function buildCalendarCard(): ChatAttachment {
  return {
    type: "calendar",
    events: [
      { title: t("aiCards.arriveMinsk"), date: t("aiCards.julyDate", { day: 15 }), time: "14:00" },
      { title: t("aiCards.castleExcursion"), date: t("aiCards.julyDate", { day: 17 }), time: "09:00" },
      { title: t("aiCards.hotelCheckout"), date: t("aiCards.julyDate", { day: 19 }), time: "11:00" },
    ],
  };
}

import type { TravelRoute } from "@/lib/ai";

export function buildRouteUpdateCard(tripName: string, route: TravelRoute): ChatAttachment {
  const points = route.points.map((p) => p.name);
  return {
    type: "route-update",
    points,
    summary:
      route.description?.trim() ||
      `Маршрут «${tripName}»${route.totalDuration ? ` — ${route.totalDuration}` : ""}`,
    stops: route.points.map((p) => ({
      name: p.name,
      catalogId: p.id,
      coordinates: p.coordinates,
      description: p.description,
    })),
  };
}

export function buildQuickPicksCard(): ChatAttachment {
  return {
    type: "quick-picks",
    items: [
      { id: "q1", label: t("booking.hotels"), prompt: t("aiCards.promptHotels"), image: ALESYA_IMAGES.hotel },
      { id: "q2", label: t("tripWorkspace.budget.categories.food"), prompt: t("aiCards.promptFood"), image: ALESYA_IMAGES.draniki },
      { id: "q3", label: t("tripWorkspace.cards.budget"), prompt: t("aiCards.promptBudget"), image: ALESYA_IMAGES.minsk },
      { id: "q4", label: t("tripWorkspace.cards.transport"), prompt: t("aiCards.promptTransport"), image: ALESYA_IMAGES.train },
    ],
  };
}
