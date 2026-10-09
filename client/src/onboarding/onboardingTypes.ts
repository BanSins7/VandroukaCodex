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
  /** Snapshot used by later onboarding steps when catalog API is unavailable. */
  title?: string;
  coordinates?: [number, number];
  city?: string;
  duration?: string;
}

export interface RouteServiceStopSelection {
  id: string;
  anchorId: string;
  kind: "lodging" | "food";
  name: string;
  description: string;
  coordinates: [number, number];
  city?: string;
  region?: string;
  priceLabel?: string;
}

export interface RoutePlanningState {
  /** True once the initial catalog route has been generated or the user edits it. */
  routeInitialized: boolean;
  selectedRouteStops: RouteStop[];
  /** Verified AI/RAG food and accommodation points shown separately on map. */
  servicePlaceIds: string[];
  /** Food/lodging explicitly selected by the user for a route attraction. */
  selectedServiceStops: RouteServiceStopSelection[];
  recommendedPlaceIds: string[];
  dismissedSuggestedPlaceIds?: string[];
  dismissedSuggestedEventIds?: string[];
  selectedPlaceModalId: string | null;
  lastAlesyaQuery: string;
}

export type PreferredTransport = "car" | "train" | "bus" | "flight" | "mixed";

export type TransportMode = "car" | "train" | "bus" | "suburban" | "flight" | "taxi" | "mixed";

export type TransportActionType =
  | "book"
  | "schedule"
  | "train-schedule"
  | "bus-schedule"
  | "car-map-route"
  | "schedule-unavailable"
  | "schedule-help"
  | "local-route"
  | "open-app"
  | "help"
  | "unavailable"
  // Taxi / transfer provider actions (root-cause fix for broken Kiwitaxi links):
  //   "kiwitaxi"   — generic Kiwitaxi landing page (no fake from/to query)
  //   "map"        — same-city pair → Google Maps route instead of bad Kiwitaxi URL
  | "kiwitaxi"
  | "map"
  // Schedule couldn't be built automatically — user picks Yandex stations
  // manually so we never fall back to a Google Maps driving link as a
  // Bus/Train primary action. Same provider/secondary-action rules as
  // "schedule-help": no primary URL, optional Google Maps secondary.
  | "station-selection-needed";

export interface TransportSegment {
  fromPlaceId?: string;
  toPlaceId?: string;
  fromLabel: string;
  toLabel: string;
  /** Resolver city (for logic + subtitles), never the main card title. */
  fromCity?: string;
  toCity?: string;
  /** Real route point titles (POI / attraction / origin) — used as card titles. */
  fromTitle?: string;
  toTitle?: string;
  /** `{fromTitle} → {toTitle}` for the card main title. */
  displayTitle?: string;
  /** i18n key for the short subtitle line (e.g. transportLocalRouteCity). */
  displaySubtitleKey?: string;
  /** Whether both endpoints resolved to the same city. */
  isSameCity?: boolean;
  mode: TransportMode;
  durationMinutes?: number;
  priceByn?: number;
  provider?: string;
  actionType: TransportActionType;
  actionUrl: string;
  /** Secondary/tertiary action URL (e.g. map fallback for Bus/Train schedule-unavailable). */
  secondaryActionUrl?: string;
  /** i18n key for the secondary action label (defaults to "Open map route"). */
  secondaryActionLabelKey?: string;
  /** Provider that owns the primary action: "yandex-rasp" / "google-maps" / "none".
   *  Drives the strict action model (see validateTransportAction). */
  actionProvider?: "yandex-rasp" | "yandex-travel" | "yandex-maps" | "google-maps" | "none";
  /** Human-readable reason injected by the resolver (i18n key), surfaced to UI. */
  actionReasonKey?: string;
  actionReasonFallback?: string;
  /** Live schedule options from the Yandex Rasp server resolver, when fetched. */
  scheduleOptions?: TransportScheduleOption[];
  /** True when the API key was missing or upstream errored for this segment. */
  scheduleUnavailable?: boolean;
  /** True when date could not be resolved for this segment. */
  dateRequired?: boolean;
  /** True when actionUrl is a validated external link (schedule / booking / map). False/null for help/unavailable fallbacks. */
  isValidLink?: boolean;
  /** i18n key for a navigation/access-point warning shown under the action. */
  navWarningKey?: string;
  /** Type of the chosen navigation endpoint (e.g. "parking", "query-fallback"). */
  navPointType?: string;
  /** Optional transport-node warning surfaced from the resolver (i18n key). */
  warning?: string;
  /** Bus-mode: title of the resolved bus hub on the from side (e.g.
   * "Dzerzhinsk") — used in subtitle when card POI title differs. */
  fromBusHubTitle?: string;
  /** Bus-mode: title of the resolved bus hub on the to side. */
  toBusHubTitle?: string;
  /** Bus-mode: true when at least one endpoint is a nearest-hub mapping
   * (subtitle shows "nearest hub …"). */
  busHubMapping?: boolean;
  /** Verified Yandex station code (bus resolver) for the API caller, when known. */
  fromStationCode?: string | null;
  toStationCode?: string | null;
}

export interface TransportScheduleOption {
  id: string;
  transportType: "train" | "bus" | "suburban" | "flight" | "unknown";
  title: string;
  carrier: string | null;
  number: string | null;
  departureTime: string | null;
  arrivalTime: string | null;
  durationMinutes: number;
  price: { amount: number; currency: string; estimated: boolean } | null;
  hasTransfers: boolean;
  source: "yandex-rasp";
  actionType: "schedule";
  actionLabel: "Open schedule";
  actionUrl: null;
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
  selectedTripGoals: TripGoal[];
  customTripGoal: string;
  travelDates: TravelDates;
  routePlanning: RoutePlanningState;
  transport: TransportState;
}
