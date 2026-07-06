import { CITY_TO_IATA } from "@/lib/bookingUrls";
import type { TransportMode, TransportOffer } from "@/types/tripTransportBooking";
import i18n from "@/i18n/config";

const CATALOG: TransportOffer[] = [
  {
    id: "flt-lo705",
    mode: "flight",
    carrier: "LOT Polish Airlines",
    carrierCode: "LO",
    from: "WAW",
    to: "MSQ",
    departTime: "08:30",
    arriveTime: "10:45",
    duration: "1h 15m",
    price: 189,
    currency: "USD",
    badgeKey: "tripWorkspace.booking.badges.bestValue",
    badgeFallback: "Лучшая цена",
    detailsKey: "tripWorkspace.booking.offers.flightLo705",
    detailsFallback: "LO 705 • Без пересадок • Выбор места",
    direct: true,
  },
  {
    id: "flt-belavia-waw",
    mode: "flight",
    carrier: "Belavia",
    carrierCode: "B2",
    from: "WAW",
    to: "MSQ",
    departTime: "14:20",
    arriveTime: "16:40",
    duration: "1h 20m",
    price: 165,
    currency: "USD",
    detailsFallback: "B2 872 • Без пересадок • Багаж 23 кг",
    direct: true,
  },
  {
    id: "flt-belavia-msq-waw",
    mode: "flight",
    carrier: "Belavia",
    carrierCode: "B2",
    from: "MSQ",
    to: "WAW",
    departTime: "11:05",
    arriveTime: "11:35",
    duration: "1h 30m",
    price: 172,
    currency: "USD",
    detailsFallback: "B2 871 • Без пересадок",
    direct: true,
  },
  {
    id: "flt-belavia-mow",
    mode: "flight",
    carrier: "Belavia",
    carrierCode: "B2",
    from: "Moscow",
    to: "Minsk",
    departTime: "10:40",
    arriveTime: "12:05",
    duration: "1h 25m",
    price: 210,
    currency: "BYN",
    badgeKey: "tripWorkspace.booking.badges.bestValue",
    badgeFallback: "Лучшая цена",
    detailsFallback: "B2 956 • Шереметьево → Минск • Без пересадок",
    direct: true,
  },
  {
    id: "flt-aeroflot-mow",
    mode: "flight",
    carrier: "Aeroflot",
    carrierCode: "SU",
    from: "Moscow",
    to: "Minsk",
    departTime: "07:15",
    arriveTime: "08:40",
    duration: "1h 25m",
    price: 195,
    currency: "BYN",
    detailsFallback: "SU 1830 • Утренний рейс",
    direct: true,
  },
  {
    id: "flt-aeroflot-mow-evening",
    mode: "flight",
    carrier: "Aeroflot",
    carrierCode: "SU",
    from: "Moscow",
    to: "Minsk",
    departTime: "19:50",
    arriveTime: "21:15",
    duration: "1h 25m",
    price: 228,
    currency: "BYN",
    badgeKey: "tripWorkspace.booking.badges.fastest",
    badgeFallback: "Удобное время",
    detailsFallback: "SU 1836 • Вечерний рейс",
    direct: true,
  },
  {
    id: "flt-lufthansa",
    mode: "flight",
    carrier: "Lufthansa",
    carrierCode: "LH",
    from: "WAW",
    to: "MSQ",
    departTime: "06:15",
    arriveTime: "11:30",
    duration: "4h 15m",
    price: 210,
    currency: "USD",
    detailsFallback: "1 пересадка через Frankfurt",
    direct: false,
  },
  {
    id: "trn-belarus",
    mode: "train",
    carrier: "БЧ (Белорусская ж/д)",
    from: "Minsk",
    to: "Brest",
    departTime: "07:45",
    arriveTime: "11:20",
    duration: "3h 35m",
    price: 18,
    currency: "BYN",
    badgeKey: "tripWorkspace.booking.badges.fastest",
    badgeFallback: "Быстрее",
    detailsFallback: "Экспресс • 2-й класс • Wi‑Fi",
    direct: true,
  },
  {
    id: "trn-night",
    mode: "train",
    carrier: "БЧ (Белорусская ж/д)",
    from: "Minsk",
    to: "Brest",
    departTime: "23:10",
    arriveTime: "05:40",
    duration: "6h 30m",
    price: 24,
    currency: "BYN",
    detailsFallback: "Ночной • Купе • Экономия на отеле",
    direct: true,
  },
  {
    id: "trn-mow-minsk",
    mode: "train",
    carrier: "РЖД / БЧ",
    from: "Moscow",
    to: "Minsk",
    departTime: "22:35",
    arriveTime: "07:12",
    duration: "8h 37m",
    price: 85,
    currency: "BYN",
    detailsFallback: "Поезд № 002 • Плацкарт / купе",
    direct: true,
  },
  {
    id: "trn-mow-minsk-day",
    mode: "train",
    carrier: "РЖД / БЧ",
    from: "Moscow",
    to: "Minsk",
    departTime: "08:05",
    arriveTime: "16:48",
    duration: "8h 43m",
    price: 92,
    currency: "BYN",
    badgeKey: "tripWorkspace.booking.badges.cheapest",
    badgeFallback: "Дешевле",
    detailsFallback: "Дневной • Сидячие и плацкарт",
    direct: true,
  },
  {
    id: "bus-euro",
    mode: "bus",
    carrier: "Ecolines",
    from: "Minsk",
    to: "Grodno",
    departTime: "09:00",
    arriveTime: "12:15",
    duration: "3h 15m",
    price: 14,
    currency: "BYN",
    badgeKey: "tripWorkspace.booking.badges.cheapest",
    badgeFallback: "Дешевле",
    detailsFallback: "Комфорт • Розетки • 1 багаж",
    direct: true,
  },
  {
    id: "bus-minsktrans",
    mode: "bus",
    carrier: "Минсктранс",
    from: "Minsk",
    to: "Grodno",
    departTime: "13:30",
    arriveTime: "17:10",
    duration: "3h 40m",
    price: 11,
    currency: "BYN",
    detailsFallback: "Региональный • Центральный автовокзал",
    direct: true,
  },
  {
    id: "bus-flix",
    mode: "bus",
    carrier: "FlixBus",
    from: "Minsk",
    to: "Grodno",
    departTime: "18:00",
    arriveTime: "21:25",
    duration: "3h 25m",
    price: 16,
    currency: "BYN",
    detailsFallback: "USB • Билет в приложении",
    direct: true,
  },
];

const CITY_ALIASES: string[][] = [
  ["waw", "warsaw", "варшава"],
  ["msq", "minsk", "минск", "мінск"],
  ["mow", "moscow", "москва"],
  ["brest", "брест", "брэст", "bqt"],
  ["grodno", "гродно", "гродна", "gna"],
  ["vitebsk", "витебск", "віцебск", "vtb"],
  ["gomel", "гомель", "gme"],
  ["mogilev", "могилев", "могилёв", "могілёў", "mvq"],
  ["saint-petersburg", "petersburg", "петербург", "санкт-петербург", "led"],
  ["vilnius", "вильнюс", "vno"],
  ["riga", "рига", "rix"],
  ["kyiv", "kiev", "киев", "київ", "iev"],
];

function cityTokens(value: string): string[] {
  const normalized = value.trim().toLowerCase();
  if (!normalized) return [];

  if (/^[a-z]{3}$/i.test(normalized)) {
    const iata = normalized.toUpperCase();
    const fromMap = Object.entries(CITY_TO_IATA).find(([, code]) => code === iata);
    if (fromMap) return cityTokens(fromMap[0]);
    return [normalized];
  }

  for (const group of CITY_ALIASES) {
    if (group.some((token) => normalized === token || normalized.includes(token) || token.includes(normalized))) {
      return group;
    }
  }

  return [normalized];
}

function citiesMatch(search: string, offerCity: string): boolean {
  if (!search.trim()) return true;
  const searchTokens = cityTokens(search);
  const offerTokens = cityTokens(offerCity);
  return searchTokens.some((token) => offerTokens.includes(token));
}

function routeUsesBelarus(from: string, to: string): boolean {
  const tokens = [...cityTokens(from), ...cityTokens(to)];
  const byMarkers = ["minsk", "минск", "мінск", "msq", "brest", "брест", "grodno", "гродно"];
  return tokens.some((t) => byMarkers.includes(t));
}

function routeKey(mode: TransportMode, from: string, to: string): string {
  return `${mode}:${cityTokens(from).join("|")}:${cityTokens(to).join("|")}`;
}

function generatePlanningOffers(mode: TransportMode, from: string, to: string): TransportOffer[] {
  const fromLabel = from.trim();
  const toLabel = to.trim();
  const currency = routeUsesBelarus(from, to) ? "BYN" : "USD";
  const key = routeKey(mode, from, to);

  if (mode === "flight") {
    return [
      {
        id: `gen-flt-1-${key}`,
        mode,
        carrier: "Belavia",
        carrierCode: "B2",
        from: fromLabel,
        to: toLabel,
        departTime: "10:40",
        arriveTime: "12:05",
        duration: "1h 25m",
        price: currency === "BYN" ? 210 : 165,
        currency,
        badgeKey: "tripWorkspace.booking.badges.bestValue",
        badgeFallback: "Лучшая цена",
        detailsFallback: "Ориентир для группы • Уточните на Яндекс Путешествиях",
        direct: true,
      },
      {
        id: `gen-flt-2-${key}`,
        mode,
        carrier: "Aeroflot",
        carrierCode: "SU",
        from: fromLabel,
        to: toLabel,
        departTime: "07:15",
        arriveTime: "08:40",
        duration: "1h 25m",
        price: currency === "BYN" ? 195 : 178,
        currency,
        detailsFallback: "Утренний рейс • Цена ориентировочная",
        direct: true,
      },
      {
        id: `gen-flt-3-${key}`,
        mode,
        carrier: i18n.t("transportOffers.carrierWithConnection"),
        from: fromLabel,
        to: toLabel,
        departTime: "13:20",
        arriveTime: "18:45",
        duration: "5h 25m",
        price: currency === "BYN" ? 165 : 142,
        currency,
        detailsFallback: "1 пересадка • Обычно дешевле прямого",
        direct: false,
      },
    ];
  }

  if (mode === "train") {
    return [
      {
        id: `gen-trn-1-${key}`,
        mode,
        carrier: "БЧ / РЖД",
        from: fromLabel,
        to: toLabel,
        departTime: "08:05",
        arriveTime: "16:48",
        duration: "8h 43m",
        price: currency === "BYN" ? 92 : 48,
        currency,
        badgeKey: "tripWorkspace.booking.badges.cheapest",
        badgeFallback: "Дешевле",
        detailsFallback: "Дневной поезд • Ориентир для планирования",
        direct: true,
      },
      {
        id: `gen-trn-2-${key}`,
        mode,
        carrier: "БЧ / РЖД",
        from: fromLabel,
        to: toLabel,
        departTime: "22:35",
        arriveTime: "07:12",
        duration: "8h 37m",
        price: currency === "BYN" ? 85 : 44,
        currency,
        detailsFallback: "Ночной • Плацкарт / купе",
        direct: true,
      },
    ];
  }

  return [
    {
      id: `gen-bus-1-${key}`,
      mode,
      carrier: i18n.t("transportOffers.intercityBus"),
      from: fromLabel,
      to: toLabel,
      departTime: "09:00",
      arriveTime: "13:30",
      duration: "4h 30m",
      price: currency === "BYN" ? 28 : 22,
      currency,
      badgeKey: "tripWorkspace.booking.badges.cheapest",
      badgeFallback: "Дешевле",
      detailsFallback: "Расписание на Яндекс Расписаниях",
      direct: true,
    },
    {
      id: `gen-bus-2-${key}`,
      mode,
      carrier: i18n.t("transportOffers.intercityBus"),
      from: fromLabel,
      to: toLabel,
      departTime: "15:15",
      arriveTime: "20:05",
      duration: "4h 50m",
      price: currency === "BYN" ? 32 : 25,
      currency,
      detailsFallback: "Вечерний рейс • Ориентир для группы",
      direct: true,
    },
  ];
}

/** Planning offers for a route — catalog first, synthetic fallback for any city pair. */
export function searchTransportOffers(mode: TransportMode, from: string, to: string): TransportOffer[] {
  const matched = CATALOG.filter(
    (offer) => offer.mode === mode && citiesMatch(from, offer.from) && citiesMatch(to, offer.to)
  ).map((offer) => ({
    ...offer,
    from: from.trim() || offer.from,
    to: to.trim() || offer.to,
  }));

  if (matched.length > 0) {
    return matched.sort((a, b) => a.price - b.price);
  }

  return generatePlanningOffers(mode, from, to);
}

export function findTransportOfferById(id: string, mode: TransportMode, from: string, to: string): TransportOffer | undefined {
  return searchTransportOffers(mode, from, to).find((offer) => offer.id === id);
}
