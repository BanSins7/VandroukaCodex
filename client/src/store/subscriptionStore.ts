import { create } from "zustand";
import { api } from "@/lib/apiClient";
import { SubscriptionTier, getFeatureAccess, type FeatureAccess } from "@/types/subscription";
import type {
  BillingMe,
  BillingPayment,
  BillingPlan,
  BillingProviderState,
  BillingSubscription,
  TripBillingAccess,
} from "@/types/billing";

interface SubscriptionState {
  subscription: BillingSubscription | null;
  tier: SubscriptionTier;
  features: FeatureAccess;
  isLoading: boolean;
  tester: boolean;
  qaPaidOverride: boolean;
  provider: BillingProviderState | null;
  payments: BillingPayment[];
  plans: BillingPlan[];
  tripAccess: Record<string, TripBillingAccess>;
  canUse: (feature: keyof FeatureAccess) => boolean;
  canUseForTrip: (tripId: string | null | undefined, feature: keyof FeatureAccess) => boolean;
  checkLimit: (currentCount: number, feature: keyof FeatureAccess) => boolean;
  loadSubscription: () => Promise<void>;
  loadTripAccess: (tripId: string) => Promise<TripBillingAccess>;
  refreshPayment: (paymentId: string) => Promise<BillingPayment | null>;
  reset: () => void;
}

const initial = {
  subscription: null,
  tier: SubscriptionTier.FREE,
  features: getFeatureAccess(SubscriptionTier.FREE),
  isLoading: false,
  tester: false,
  qaPaidOverride: false,
  provider: null,
  payments: [] as BillingPayment[],
  plans: [] as BillingPlan[],
  tripAccess: {} as Record<string, TripBillingAccess>,
};

export const useSubscriptionStore = create<SubscriptionState>((set, get) => ({
  ...initial,
  canUse: (feature) => {
    const value = get().features[feature];
    return typeof value === "boolean" ? value : value !== null;
  },
  canUseForTrip: (tripId, feature) => {
    const access = tripId ? get().tripAccess[tripId] : undefined;
    const tier = access?.tier ?? get().tier;
    const value = getFeatureAccess(tier)[feature];
    return typeof value === "boolean" ? value : value !== null;
  },
  checkLimit: (currentCount, feature) => {
    const limit = get().features[feature];
    if (typeof limit === "number") return currentCount < limit;
    return limit === null;
  },
  loadSubscription: async () => {
    set({ isLoading: true });
    try {
      const data = await api.get<BillingMe>("/billing/me");
      const tier = data.tier ?? SubscriptionTier.FREE;
      set({
        subscription: data.subscription,
        tier,
        features: getFeatureAccess(tier),
        tester: data.tester,
        qaPaidOverride: Boolean(data.qaPaidOverride),
        provider: data.provider,
        payments: data.payments ?? [],
        plans: data.plans ?? [],
        isLoading: false,
      });
    } catch (error) {
      set({ isLoading: false });
      throw error;
    }
  },
  loadTripAccess: async (tripId) => {
    const access = await api.get<TripBillingAccess>(`/billing/access/${encodeURIComponent(tripId)}`);
    set((state) => ({ tripAccess: { ...state.tripAccess, [tripId]: access } }));
    return access;
  },
  refreshPayment: async (paymentId) => {
    try {
      const response = await api.get<{ payment: BillingPayment }>(`/billing/payments/${encodeURIComponent(paymentId)}`);
      set((state) => ({
        payments: [response.payment, ...state.payments.filter((item) => item.id !== response.payment.id)],
      }));
      return response.payment;
    } catch {
      return null;
    }
  },
  reset: () => set(initial),
}));
