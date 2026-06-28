import type { SavedTransportBooking, TransportMode } from "@/types/tripTransportBooking";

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

const BASE_LEG_MODE_OPTIONS: Omit<RouteLegModeOption, "duration" | "distance" | "via">[] = [
  { mode: "drive", labelKey: "tripWorkspace.route.drive", fallback: "На авто" },
  { mode: "bus", labelKey: "tripWorkspace.route.bus", fallback: "Автобус" },
  { mode: "train", labelKey: "tripWorkspace.route.train", fallback: "Поезд" },
];

export function getLegModeOptions(leg?: RouteLeg): RouteLegModeOption[] {
  return BASE_LEG_MODE_OPTIONS.map((option) => ({
    ...option,
    duration: leg?.duration ?? "—",
    distance: leg?.distance ?? "—",
    via: leg?.via,
  }));
}

export function bookingsForLegMode(
  mode: RouteLegMode,
  saved: SavedTransportBooking[]
): SavedTransportBooking[] {
  const transportMode: TransportMode | null =
    mode === "flight" ? "flight" : mode === "train" ? "train" : mode === "bus" ? "bus" : null;
  if (!transportMode) return [];
  return saved.filter((b) => b.mode === transportMode && b.status === "confirmed");
}

export function applyLegModeOption(
  leg: RouteLeg,
  option: RouteLegModeOption,
  bookedBookingId?: string | null
): RouteLeg {
  return {
    ...leg,
    mode: option.mode,
    duration: option.duration,
    distance: option.distance,
    via: option.via,
    bookedBookingId: bookedBookingId ?? undefined,
  };
}
