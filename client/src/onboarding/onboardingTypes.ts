export type TripType = "solo" | "friends";

export type BudgetMode = "use-budget" | "no-limit";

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

export type OnboardingStep = "tripType" | "inviteFriends" | "budget" | "placeholder";

export interface OnboardingState {
  step: OnboardingStep;
  tripType: TripType | null;
  selectedFriends: OnboardingParticipant[];
  emailInvites: OnboardingEmailInvite[];
  budgetMode: BudgetMode;
  budgetAmount: number;
  budgetAllocation: BudgetAllocation;
}
