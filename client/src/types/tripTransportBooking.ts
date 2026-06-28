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

export function getDefaultSearch(
  mode: TransportMode,
  tripStart?: string,
  tripEnd?: string
): TransportSearchDefaults {
  const defaults: Record<TransportMode, Omit<TransportSearchDefaults, "passengers">> = {
    flight: {
      from: "MSQ",
      to: "WAW",
      departDate: tripStart ?? "",
      returnDate: tripEnd ?? "",
    },
    train: { from: "Minsk", to: "Brest", departDate: tripStart ?? "", returnDate: "" },
    bus: { from: "Minsk", to: "Grodno", departDate: tripStart ?? "", returnDate: "" },
  };
  return { ...defaults[mode], passengers: 1 };
}

export function formatOfferPrice(price: number, currency: TransportOffer["currency"]): string {
  if (currency === "USD") return `$${price}`;
  if (currency === "EUR") return `€${price}`;
  return `${price} BYN`;
}
