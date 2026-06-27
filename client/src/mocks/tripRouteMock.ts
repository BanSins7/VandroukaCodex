import { ALESYA_IMAGES } from "@/mocks/alesyaCardAssets";
import type { SavedTransportBooking, TransportMode } from "@/mocks/tripTransportBookingMock";

export interface RouteStopTag {
  id: string;
  labelKey: string;
  fallback: string;
  tone?: "brand" | "success" | "warning" | "neutral";
}

export interface RouteStop {
  id: string;
  day: number;
  time: string;
  name: string;
  description: string;
  coordinates: [number, number];
  image?: string;
  tags: RouteStopTag[];
  showStart?: boolean;
}

export type RouteLegMode = "drive" | "bus" | "train" | "flight" | "walk";

export interface RouteLeg {
  id: string;
  fromStopId: string;
  toStopId: string;
  mode: RouteLegMode;
  duration: string;
  distance: string;
  via?: string;
  /** Linked ticket from the booking section */
  bookedBookingId?: string;
}

export interface RouteLegModeOption {
  mode: RouteLegMode;
  duration: string;
  distance: string;
  via?: string;
  labelKey: string;
  fallback: string;
}

export interface TripRoutePlan {
  stops: RouteStop[];
  legs: RouteLeg[];
}

export const ROUTE_LEG_MODES: {
  mode: RouteLegMode;
  labelKey: string;
  fallback: string;
  mapColor: string;
}[] = [
  { mode: "drive", labelKey: "tripWorkspace.route.drive", fallback: "На авто", mapColor: "#4D7895" },
  { mode: "bus", labelKey: "tripWorkspace.route.bus", fallback: "Автобус", mapColor: "#0f766e" },
  { mode: "train", labelKey: "tripWorkspace.route.train", fallback: "Поезд", mapColor: "#7c3aed" },
  { mode: "flight", labelKey: "tripWorkspace.route.flight", fallback: "Самолёт", mapColor: "#0369a1" },
  { mode: "walk", labelKey: "tripWorkspace.route.walk", fallback: "Пешком", mapColor: "#64748b" },
];

export function legMapColor(mode: RouteLegMode): string {
  return ROUTE_LEG_MODES.find((m) => m.mode === mode)?.mapColor ?? "#4D7895";
}

/** Saved tickets that can be attached to a route leg */
export const ROUTE_SAVED_TRANSPORT: SavedTransportBooking[] = [
  {
    id: "saved-lo705",
    offerId: "flt-lo705",
    mode: "flight",
    title: "WAW → MSQ",
    date: "2024-07-16",
    status: "confirmed",
    amount: "$189",
    details: "LO 705 • 08:30 – 10:45 • Seat 12A",
  },
  {
    id: "saved-bus-mir",
    offerId: "bus-minsktrans",
    mode: "bus",
    title: "Minsk → Mir",
    date: "2024-07-16",
    status: "confirmed",
    amount: "$11",
    details: "Minsktrans • 09:15 – 10:35 • Seat 4",
  },
  {
    id: "saved-train-brest",
    offerId: "trn-belarus",
    mode: "train",
    title: "Minsk → Brest",
    date: "2024-07-18",
    status: "confirmed",
    amount: "$18",
    details: "Express • 07:45 – 11:20 • 2nd class",
  },
];

export const LEG_MODE_OPTIONS: Record<string, RouteLegModeOption[]> = {
  "leg-minsk-mir": [
    { mode: "drive", duration: "1h 20m", distance: "98 km", via: "M1", labelKey: "tripWorkspace.route.drive", fallback: "На авто" },
    { mode: "bus", duration: "1h 25m", distance: "96 km", labelKey: "tripWorkspace.route.bus", fallback: "Автобус" },
    { mode: "train", duration: "1h 40m", distance: "95 km", labelKey: "tripWorkspace.route.train", fallback: "Поезд" },
  ],
  "leg-mir-nesvizh": [
    { mode: "drive", duration: "40m", distance: "32 km", labelKey: "tripWorkspace.route.drive", fallback: "На авто" },
    { mode: "bus", duration: "45m", distance: "34 km", labelKey: "tripWorkspace.route.bus", fallback: "Автобус" },
    { mode: "train", duration: "55m", distance: "38 km", labelKey: "tripWorkspace.route.train", fallback: "Поезд" },
  ],
};

export function bookingsForLegMode(mode: RouteLegMode): SavedTransportBooking[] {
  const transportMode: TransportMode | null =
    mode === "flight" ? "flight" : mode === "train" ? "train" : mode === "bus" ? "bus" : null;
  if (!transportMode) return [];
  return ROUTE_SAVED_TRANSPORT.filter((b) => b.mode === transportMode && b.status === "confirmed");
}

export function findRouteBooking(id: string | undefined): SavedTransportBooking | undefined {
  if (!id) return undefined;
  return ROUTE_SAVED_TRANSPORT.find((b) => b.id === id);
}

export const DEFAULT_ROUTE_PLAN: TripRoutePlan = {
  stops: [
    {
      id: "stop-minsk",
      day: 1,
      time: "09:00",
      name: "Minsk Old Town",
      description:
        "Start the day in the historic center — Independence Avenue, Upper Town, and the Holy Spirit Cathedral.",
      coordinates: [53.9023, 27.5615],
      image: ALESYA_IMAGES.minsk,
      tags: [
        { id: "walk", labelKey: "tripWorkspace.route.tags.walkingTour", fallback: "Walking tour", tone: "neutral" },
      ],
      showStart: true,
    },
    {
      id: "stop-mir",
      day: 1,
      time: "10:30",
      name: "Mir Castle Complex",
      description:
        "UNESCO World Heritage site. Explore the courtyard, dungeons, and the Italian Renaissance gardens.",
      coordinates: [53.4512, 26.4728],
      image: ALESYA_IMAGES.castle,
      tags: [
        { id: "tickets", labelKey: "tripWorkspace.route.tags.ticketsBooked", fallback: "Tickets booked", tone: "success" },
        { id: "lunch", labelKey: "tripWorkspace.route.tags.lunchNearby", fallback: "Lunch nearby", tone: "brand" },
      ],
    },
    {
      id: "stop-nesvizh",
      day: 1,
      time: "17:00",
      name: "Nesvizh Castle",
      description: "Dinner reservation confirmed at the castle restaurant. Evening walk through the park.",
      coordinates: [53.2228, 26.6919],
      image: ALESYA_IMAGES.castle,
      tags: [
        { id: "dinner", labelKey: "tripWorkspace.route.tags.dinnerConfirmed", fallback: "Dinner confirmed", tone: "success" },
      ],
    },
  ],
  legs: [
    {
      id: "leg-minsk-mir",
      fromStopId: "stop-minsk",
      toStopId: "stop-mir",
      mode: "bus",
      duration: "1h 25m",
      distance: "96 km",
      bookedBookingId: "saved-bus-mir",
    },
    {
      id: "leg-mir-nesvizh",
      fromStopId: "stop-mir",
      toStopId: "stop-nesvizh",
      mode: "drive",
      duration: "40m",
      distance: "32 km",
    },
  ],
};

export function applyLegModeOption(leg: RouteLeg, option: RouteLegModeOption, bookedBookingId?: string | null): RouteLeg {
  return {
    ...leg,
    mode: option.mode,
    duration: option.duration,
    distance: option.distance,
    via: option.via,
    bookedBookingId: bookedBookingId ?? undefined,
  };
}
