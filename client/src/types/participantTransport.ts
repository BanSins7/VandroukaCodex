export type ParticipantTransportMode = "car" | "bus" | "train" | "flight" | "transit" | "walking";
export type ParticipantPlanStatus = "draft" | "confirmed" | "stale" | "unavailable";
export type ParticipantColorKey = "indigo" | "amber" | "teal" | "magenta" | "sky" | "lime" | "violet" | "coral";

export type VerifiedTravelPlace = {
  label: string;
  city: string;
  country: string;
  countryCode: string | null;
  coordinates: [number, number];
  source: "nominatim" | "route-stop";
  sourceId: string;
  verifiedAt: string;
};

export type ParticipantTravelLeg = {
  id: string;
  direction: "outbound" | "return";
  sequence: number;
  from: VerifiedTravelPlace;
  to: VerifiedTravelPlace;
  mode: ParticipantTransportMode;
  status: "ready" | "unavailable";
  geometry: [number, number][] | null;
  geometrySource: "osrm" | "semantic-flight" | "estimated-line" | null;
  providerSource: string | null;
  fetchedAt: string;
  expiresAt: string | null;
  durationMinutes: number | null;
  distanceKm: number | null;
  offers: Array<{
    title: string;
    number: string | null;
    departure: string | null;
    arrival: string | null;
  }>;
  actions: Array<{ kind: "route" | "fuel"; url: string }>;
};

export type ParticipantTravelPlan = {
  id: string;
  tripId: string;
  membershipId: string;
  userId: string;
  userName: string;
  userAvatar: string | null;
  origin: VerifiedTravelPlace;
  destination: VerifiedTravelPlace;
  returnPlace: VerifiedTravelPlace;
  transit: VerifiedTravelPlace[];
  outboundAt: string;
  returnAt: string;
  mode: ParticipantTransportMode;
  providerOffer: Record<string, unknown> | null;
  providerSource: string | null;
  providerFetchedAt: string | null;
  providerExpiresAt: string | null;
  estimatedDurationMinutes: number | null;
  estimatedDistanceKm: number | null;
  estimatedCost: number | null;
  currency: "BYN" | "EUR" | "USD" | "RUB";
  colorKey: ParticipantColorKey;
  status: ParticipantPlanStatus;
  revision: number;
  legs: ParticipantTravelLeg[];
  updatedAt: string;
};

export type ParticipantTransportSnapshot = {
  participants: Array<{
    membershipId: string;
    userId: string;
    name: string;
    avatar: string | null;
    role: "organizer" | "member";
  }>;
  plans: ParticipantTravelPlan[];
  costs: Array<{
    membershipId: string;
    userId: string;
    amount: number | null;
    currency: "BYN" | "EUR" | "USD" | "RUB";
    estimateLabel: "manual-estimate" | "local-estimate";
    source: string | null;
    fetchedAt: string | null;
    expiresAt: string | null;
    status: ParticipantPlanStatus;
  }>;
};

export type SaveParticipantTravelPlanPayload = {
  revision: number;
  originQuery: string;
  returnQuery?: string;
  transitQueries: string[];
  destinationQuery: string;
  destinationStopId?: string;
  outboundAt: string;
  returnAt: string;
  mode: ParticipantTransportMode;
  currency?: string;
  estimatedCost?: number | null;
  confirm: boolean;
};
