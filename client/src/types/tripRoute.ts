import type { TransitRouteSegment } from "@/lib/transitRouteModel";
import type { SavedTransportBooking, TransportMode } from "@/types/tripTransportBooking";

export interface RouteStopTag {
  id: string;
  labelKey: string;
  tone?: "brand" | "success" | "warning" | "neutral";
}

export type RouteStopType =
  | "attraction"
  | "accommodation"
  | "restaurant"
  | "transport"
  | "fuel"
  | "walk"
  | "note"
  | "service"
  | "start"
  | "custom";

export type RouteStopSource =
  | "site-places"
  | "provider"
  | "external-search"
  | "estimated"
  | "user-choice";

export interface RouteStopCost {
  amount: number;
  currency: string;
  estimated: boolean;
  source?: string;
  minAmount?: number;
  maxAmount?: number;
}

export interface RouteStop {
  id: string;
  type?: RouteStopType;
  placeId?: string;
  place_id?: string;
  /** For service stops (accommodation/restaurant): the id of the attraction
   *  they are anchored to. Used by the route map to draw a thin connector line
   *  from the service stop back to its parent attraction. */
  anchorId?: string;
  day: number;
  time: string;
  name: string;
  description: string;
  coordinates: [number, number];
  image?: string;
  tags: RouteStopTag[];
  showStart?: boolean;
  city?: string;
  region?: string;
  source?: RouteStopSource;
  requiresUserChoice?: boolean;
  requires_user_choice?: boolean;
  actionUrl?: string;
  action_url?: string;
  cost?: RouteStopCost;
  cost_json?: RouteStopCost;
  estimatedDurationMinutes?: number;
  estimated_duration_minutes?: number;
}

export type RouteLegMode = "drive" | "bus" | "train" | "flight" | "walk" | "transit";

export interface RouteLeg {
  id: string;
  fromStopId: string;
  toStopId: string;
  mode: RouteLegMode;
  duration: string;
  distance: string;
  via?: string;
  bookedBookingId?: string;
  segments?: TransitRouteSegment[];
}

export interface RouteLegModeOption {
  mode: RouteLegMode;
  duration: string;
  distance: string;
  via?: string;
  labelKey: string;
}

export interface TripRoutePlan {
  stops: RouteStop[];
  legs: RouteLeg[];
}

export const ROUTE_LEG_MODES: {
  mode: RouteLegMode;
  labelKey: string;
  mapColor: string;
}[] = [
  { mode: "drive", labelKey: "tripWorkspace.route.drive", mapColor: "#4D7895" },
  { mode: "bus", labelKey: "tripWorkspace.route.bus", mapColor: "#5F86A3" },
  { mode: "train", labelKey: "tripWorkspace.route.train", mapColor: "#6F72B8" },
  { mode: "flight", labelKey: "tripWorkspace.route.flight", mapColor: "#3F6F91" },
  { mode: "walk", labelKey: "tripWorkspace.route.walk", mapColor: "#6B7C8F" },
  { mode: "transit", labelKey: "tripWorkspace.route.transit", mapColor: "#527E75" },
];

export function legMapColor(mode: RouteLegMode): string {
  return ROUTE_LEG_MODES.find((m) => m.mode === mode)?.mapColor ?? "#4D7895";
}

const BASE_LEG_MODE_OPTIONS: Omit<RouteLegModeOption, "duration" | "distance" | "via">[] = [
  { mode: "drive", labelKey: "tripWorkspace.route.drive" },
  { mode: "bus", labelKey: "tripWorkspace.route.bus" },
  { mode: "train", labelKey: "tripWorkspace.route.train" },
  { mode: "transit", labelKey: "tripWorkspace.route.transit" },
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
