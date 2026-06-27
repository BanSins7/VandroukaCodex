export type TripType = "solo" | "friends";

export type BudgetMode = "use-budget" | "no-limit";

export type TripGoal = "gastro" | "castles" | "nature" | "active" | "culture" | "family";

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
  | "placeholder";

export interface OnboardingState {
  step: OnboardingStep;
  tripType: TripType | null;
  selectedFriends: OnboardingParticipant[];
  emailInvites: OnboardingEmailInvite[];
  budgetMode: BudgetMode;
  budgetAmount: number;
  budgetAllocation: BudgetAllocation;
  departureLocation: DepartureLocation;
  selectedTripGoal: TripGoal;
}
