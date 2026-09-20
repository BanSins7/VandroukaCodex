import type { SubscriptionTier } from "./subscription";

export type BillingPeriod = "monthly" | "annual";
export type BillingPaymentMethod = "card" | "erip";
export type BillingMode = "unselected" | "organizer" | "individual";
export type BillingTargetKind = "user" | "trip";
export type BillingPaymentStatus = "pending" | "processing" | "paid" | "failed" | "cancelled" | "refunded";

export type BillingPlan = {
  tier: Extract<SubscriptionTier, SubscriptionTier.PAID | SubscriptionTier.ESCORT>;
  period: BillingPeriod;
  amountMinor: number;
  amount: number;
  currency: "BYN";
  placeholderPrice: boolean;
};

export type BillingPayment = {
  id: string;
  userId: string | null;
  tripId: string | null;
  targetKind: BillingTargetKind;
  tier: SubscriptionTier.PAID | SubscriptionTier.ESCORT;
  period: BillingPeriod;
  paymentMethod: BillingPaymentMethod;
  provider: "mock" | "webpay";
  providerPaymentId: string | null;
  amountMinor: number;
  amount: number;
  currency: "BYN";
  status: BillingPaymentStatus;
  createdAt: string | null;
  updatedAt: string | null;
  paidAt: string | null;
  refundedAt: string | null;
  contextTripId: string | null;
};

export type BillingSubscription = {
  id: string;
  subjectKind: BillingTargetKind;
  userId: string | null;
  tripId: string | null;
  tier: SubscriptionTier.PAID | SubscriptionTier.ESCORT;
  status: "active" | "cancelled" | "expired";
  startDate: string | null;
  endDate: string | null;
  sourcePaymentId: string | null;
  autoRenew: boolean;
  trialEndDate?: string | null;
};

export type BillingProviderState = {
  mode: "mock" | "webpay";
  mockAvailable: boolean;
  webpayReady: boolean;
  webpayCredentialsConfigured: boolean;
  webpayAdapterEnabled: boolean;
  annualEnabled: boolean;
  localPaidShortcutAvailable?: boolean;
};

export type BillingMe = {
  subscription: BillingSubscription | null;
  tier: SubscriptionTier;
  qaPaidOverride: boolean;
  tester: boolean;
  payments: BillingPayment[];
  provider: BillingProviderState;
  plans: BillingPlan[];
};

export type TripBillingAccess = {
  tier: SubscriptionTier;
  source: "free" | "user" | "trip" | "tester" | "staff";
  billingMode: BillingMode | null;
  paymentRequired: boolean;
  groupCovered: boolean;
  subscription: BillingSubscription | null;
  tester: boolean;
  isOrganizer: boolean;
};
