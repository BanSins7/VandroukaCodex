export type TransportMode = "flight" | "train" | "bus";

export interface TransportSearchDefaults {
  from: string;
  to: string;
  departDate: string;
  returnDate: string;
  passengers: number;
}

export interface TransportOffer {
  id: string;
  mode: TransportMode;
  carrier: string;
  carrierCode?: string;
  from: string;
  to: string;
  departTime: string;
  arriveTime: string;
  duration: string;
  price: number;
  currency: "USD" | "EUR" | "BYN";
  badgeKey?: string;
  badgeFallback?: string;
  detailsKey?: string;
  detailsFallback?: string;
  direct?: boolean;
}

export interface SavedTransportBooking {
  id: string;
  offerId: string;
  mode: TransportMode;
  title: string;
  date: string;
  status: "confirmed" | "pending";
  amount: string;
  details: string;
}

export const TRANSPORT_MODES: { id: TransportMode; labelKey: string; fallback: string }[] = [
  { id: "flight", labelKey: "tripWorkspace.booking.tabs.flight", fallback: "Самолёты" },
  { id: "train", labelKey: "tripWorkspace.booking.tabs.train", fallback: "Поезда" },
  { id: "bus", labelKey: "tripWorkspace.booking.tabs.bus", fallback: "Автобус" },
];

export function getDefaultSearch(mode: TransportMode, tripStart?: string, tripEnd?: string): TransportSearchDefaults {
  const defaults: Record<TransportMode, Omit<TransportSearchDefaults, "passengers">> = {
    flight: { from: "Warsaw", to: "Minsk", departDate: tripStart ?? "2026-07-08", returnDate: tripEnd ?? "2026-07-24" },
    train: { from: "Minsk", to: "Brest", departDate: tripStart ?? "2026-07-17", returnDate: "" },
    bus: { from: "Minsk", to: "Grodno", departDate: tripStart ?? "2026-07-18", returnDate: "" },
  };
  return { ...defaults[mode], passengers: 1 };
}

export const TRANSPORT_OFFERS: TransportOffer[] = [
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
    badgeFallback: "Best value",
    detailsKey: "tripWorkspace.booking.offers.flightLo705",
    detailsFallback: "LO 705 • Direct • Seat selection included",
    direct: true,
  },
  {
    id: "flt-belavia",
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
    detailsKey: "tripWorkspace.booking.offers.flightBelavia",
    detailsFallback: "B2 872 • Direct • 23 kg baggage",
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
    detailsKey: "tripWorkspace.booking.offers.flightLufthansa",
    detailsFallback: "1 stop via Frankfurt • Flexible fare",
    direct: false,
  },
  {
    id: "trn-belarus",
    mode: "train",
    carrier: "Belarusian Railway",
    from: "Minsk",
    to: "Brest",
    departTime: "07:45",
    arriveTime: "11:20",
    duration: "3h 35m",
    price: 18,
    currency: "USD",
    badgeKey: "tripWorkspace.booking.badges.fastest",
    badgeFallback: "Fastest",
    detailsKey: "tripWorkspace.booking.offers.trainExpress",
    detailsFallback: "Express • 2nd class • Wi‑Fi",
    direct: true,
  },
  {
    id: "trn-night",
    mode: "train",
    carrier: "Belarusian Railway",
    from: "Minsk",
    to: "Brest",
    departTime: "23:10",
    arriveTime: "05:40",
    duration: "6h 30m",
    price: 24,
    currency: "USD",
    detailsKey: "tripWorkspace.booking.offers.trainNight",
    detailsFallback: "Night train • Couchette • Saves a hotel night",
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
    currency: "USD",
    badgeKey: "tripWorkspace.booking.badges.cheapest",
    badgeFallback: "Cheapest",
    detailsKey: "tripWorkspace.booking.offers.busEcolines",
    detailsFallback: "Comfort class • Power outlets • 1 bag included",
    direct: true,
  },
  {
    id: "bus-minsktrans",
    mode: "bus",
    carrier: "Minsktrans",
    from: "Minsk",
    to: "Grodno",
    departTime: "13:30",
    arriveTime: "17:10",
    duration: "3h 40m",
    price: 11,
    currency: "USD",
    detailsKey: "tripWorkspace.booking.offers.busMinsktrans",
    detailsFallback: "Regional service • Central bus station",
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
    currency: "USD",
    detailsKey: "tripWorkspace.booking.offers.busFlix",
    detailsFallback: "Green line • USB charging • App ticket",
    direct: true,
  },
];

/** Demo route city/IATA codes (see bookingUrls.ts). */
export const DEMO_ROUTE_CITY_CODES = {
  WAW: "WAW",
  MSQ: "MSQ",
  Minsk: "MSQ",
  Warsaw: "WAW",
  Brest: "BQT",
  Grodno: "GNA",
} as const;

export const INITIAL_SAVED_BOOKINGS: SavedTransportBooking[] = [
  {
    id: "saved-lo705",
    offerId: "flt-lo705",
    mode: "flight",
    title: "WAW → MSQ",
    date: "2026-07-08",
    status: "pending",
    amount: "$189",
    details: "LO 705 • 08:30 – 10:45 • Seat 12A",
  },
];

export function formatOfferPrice(price: number, currency: TransportOffer["currency"]): string {
  if (currency === "USD") return `$${price}`;
  if (currency === "EUR") return `€${price}`;
  return `${price} BYN`;
}

/** Match city names, IATA codes, and common aliases (Warsaw ↔ WAW). */
function cityTokens(value: string): string[] {
  const normalized = value.trim().toLowerCase();
  if (!normalized) return [];

  const aliasGroups = [
    ["waw", "warsaw", "варшава"],
    ["msq", "minsk", "минск"],
    ["brest", "брест"],
    ["grodno", "гродно"],
    ["minsk", "минск"],
  ];

  for (const group of aliasGroups) {
    if (group.some((token) => normalized.includes(token) || token.includes(normalized))) {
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

export function filterOffers(mode: TransportMode, from: string, to: string): TransportOffer[] {
  return TRANSPORT_OFFERS.filter((offer) => {
    if (offer.mode !== mode) return false;
    return citiesMatch(from, offer.from) && citiesMatch(to, offer.to);
  }).sort((a, b) => a.price - b.price);
}

export function findOfferById(id: string): TransportOffer | undefined {
  return TRANSPORT_OFFERS.find((offer) => offer.id === id);
}
