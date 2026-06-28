import type { ChatAttachment } from "@/store/tripsStore";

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
    type: "hotel-vote",
    hotels: [
      {
        id: "h1",
        name: "Minsk Marriott",
        stars: 5,
        rating: 4.8,
        nights: 4,
        price: "$520",
        badge: "Best Value",
        image: ALESYA_IMAGES.hotel,
        location: "Центр города",
      },
      {
        id: "h2",
        name: "Boutique Hotel",
        stars: 4,
        rating: 4.6,
        nights: 4,
        price: "$480",
        image: ALESYA_IMAGES.hotelBoutique,
        location: "Площадь Победы",
      },
    ],
  };
}

export function buildExcursionCard(): ChatAttachment {
  return {
    type: "excursion",
    title: "Экскурсия к замку Мира",
    image: ALESYA_IMAGES.castle,
    duration: "Полдня",
    price: "$45/чел",
    description: "Гид, трансфер из Минска и входные билеты включены.",
  };
}

export function buildRestaurantPickCard(): ChatAttachment {
  return {
    type: "restaurant-pick",
    restaurants: [
      {
        id: "r1",
        name: "Kamyanitsa",
        cuisine: "Белорусская",
        price: "$$",
        rating: 4.8,
        image: ALESYA_IMAGES.draniki,
        tag: "Драники",
      },
      {
        id: "r2",
        name: "Vasilki",
        cuisine: "Народная",
        price: "$",
        rating: 4.6,
        image: ALESYA_IMAGES.brewery,
        tag: "Семейное",
      },
      {
        id: "r3",
        name: "Grand Café",
        cuisine: "Европейская",
        price: "$$$",
        rating: 4.7,
        image: ALESYA_IMAGES.minsk,
        tag: "Центр",
      },
    ],
  };
}

export function buildActivityGridCard(): ChatAttachment {
  return {
    type: "activity-grid",
    title: "Идеи на завтра",
    items: [
      {
        id: "a1",
        title: "Верхний город",
        image: ALESYA_IMAGES.minsk,
        duration: "2 ч",
        price: "Бесплатно",
        tag: "Прогулка",
      },
      {
        id: "a2",
        title: "Национальный музей",
        image: ALESYA_IMAGES.museum,
        duration: "3 ч",
        price: "$8",
        tag: "Культура",
      },
      {
        id: "a3",
        title: "Беловежская пуща",
        image: ALESYA_IMAGES.forest,
        duration: "1 день",
        price: "$55",
        tag: "Природа",
      },
      {
        id: "a4",
        title: "Озеро Свитязь",
        image: ALESYA_IMAGES.lake,
        duration: "Полдня",
        price: "$35",
        tag: "Релакс",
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
      { id: "b1", label: "Отели", amount: "$960", share: "40%" },
      { id: "b2", label: "Транспорт", amount: "$480", share: "20%" },
      { id: "b3", label: "Еда", amount: "$600", share: "25%" },
      { id: "b4", label: "Экскурсии", amount: "$360", share: "15%" },
    ],
    perPerson: "$600 / чел",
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
        duration: "2ч 15м",
        price: "$12",
        image: ALESYA_IMAGES.train,
      },
      {
        id: "t2",
        mode: "Минивэн",
        from: "Минск",
        to: "Мир + Несвиж",
        duration: "9ч тур",
        price: "$45",
        image: ALESYA_IMAGES.castle,
      },
    ],
  };
}

export function buildPlaceSpotlightCard(): ChatAttachment {
  return {
    type: "place-spotlight",
    title: "Несвижский дворец",
    subtitle: "Жемчужина Радзивиллов",
    image: ALESYA_IMAGES.castle,
    rating: 4.9,
    tips: ["Лучшее время — утро в будни", "Билет онлайн сэкономит 20 мин", "Рядом кафе с драниками"],
    cta: "Добавить в маршрут",
  };
}

export function buildBookingCard(): ChatAttachment {
  return {
    type: "booking",
    title: "Minsk Marriott — Deluxe",
    status: "Ожидает подтверждения",
    date: "15–19 июля 2024",
    amount: "$320",
    image: ALESYA_IMAGES.hotel,
  };
}

export function buildCalendarCard(): ChatAttachment {
  return {
    type: "calendar",
    events: [
      { title: "Прилёт в Минск", date: "15 июл", time: "14:00" },
      { title: "Экскурсия к замкам", date: "17 июл", time: "09:00" },
      { title: "Выезд из отеля", date: "19 июл", time: "11:00" },
    ],
  };
}

import type { TravelRoute } from "@/lib/groq";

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
      coordinates: p.coordinates,
      description: p.description,
    })),
  };
}

export function buildQuickPicksCard(): ChatAttachment {
  return {
    type: "quick-picks",
    items: [
      { id: "q1", label: "Отели", prompt: "подбери отели 4-5 звёзд в центре", image: ALESYA_IMAGES.hotel },
      { id: "q2", label: "Еда", prompt: "рестораны с белорусской кухней", image: ALESYA_IMAGES.draniki },
      { id: "q3", label: "Бюджет", prompt: "разбей бюджет на четверых", image: ALESYA_IMAGES.minsk },
      { id: "q4", label: "Транспорт", prompt: "как добраться до замков", image: ALESYA_IMAGES.train },
    ],
  };
}
