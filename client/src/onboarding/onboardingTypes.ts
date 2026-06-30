export type TripType = "solo" | "friends";

export type BudgetMode = "use-budget" | "no-limit";

export type BudgetCurrency = "BYN" | "RUB" | "USD" | "EUR";

export type TripGoal = "gastro" | "castles" | "nature" | "active" | "culture" | "family";

export interface TravelDates {
  startDate: string | null;
  endDate: string | null;
  departureDate: string | null;
  returnDate: string | null;
  flexibleDates: boolean;
}

export const DEFAULT_TRAVEL_DATES: TravelDates = {
  startDate: null,
  endDate: null,
  departureDate: null,
  returnDate: null,
  flexibleDates: false,
};

export interface BudgetAllocation {
  transport: number;
  stay: number;
  food: number;
  fun: number;
}

export interface OnboardingParticipant {
  id: string;
  name: string;
  email?: string;
  username?: string;
  avatar?: string;
  presence?: "online" | "offline";
}

export interface OnboardingEmailInvite {
  id: string;
  email: string;
}

export interface DepartureLocation {
  label: string;
  city?: string;
  country?: string;
  lat?: number;
  lng?: number;
  source: "default" | "manual" | "browser-geolocation" | "geocode";
}

export const DEFAULT_DEPARTURE: DepartureLocation = {
  label: "Minsk, Belarus",
  city: "Minsk",
  country: "Belarus",
  source: "default",
};

export type OnboardingStep =
  | "tripType"
  | "inviteFriends"
  | "budget"
  | "departure"
  | "tripGoal"
  | "dates"
  | "routePlanning"
  | "transport"
  | "placeholder";

export interface RouteStop {
  placeId: string;
  order: number;
}

export interface RoutePlanningState {
  selectedRouteStops: RouteStop[];
  recommendedPlaceIds: string[];
  selectedPlaceModalId: string | null;
  lastAlesyaQuery: string;
}

export type PreferredTransport = "car" | "train" | "bus" | "mixed";

export type TransportMode = "car" | "train" | "bus" | "taxi" | "mixed";

export type TransportActionType = "book" | "schedule" | "open-app" | "help" | "unavailable";

export interface TransportSegment {
  fromPlaceId?: string;
  toPlaceId?: string;
  fromLabel: string;
  toLabel: string;
  mode: TransportMode;
  durationMinutes?: number;
  priceByn?: number;
  provider?: string;
  actionType: TransportActionType;
  actionUrl: string;
}

export interface TransportState {
  preferredTransport: PreferredTransport;
  segments: TransportSegment[];
}

export interface OnboardingState {
  step: OnboardingStep;
  tripType: TripType | null;
  selectedFriends: OnboardingParticipant[];
  emailInvites: OnboardingEmailInvite[];
  budgetMode: BudgetMode;
  budgetAmount: number;
  budgetCurrency: BudgetCurrency;
  budgetAllocation: BudgetAllocation;
  departureLocation: DepartureLocation;
  selectedTripGoal: TripGoal;
  customTripGoal: string;
  travelDates: TravelDates;
  routePlanning: RoutePlanningState;
  transport: TransportState;
}
