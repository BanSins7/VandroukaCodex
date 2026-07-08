import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import {
  SubscriptionTier,
  getFeatureAccess,
  FeatureAccess,
  UserSubscription
} from '../types/subscription';

interface SubscriptionState {
  subscription: UserSubscription | null;
  tier: SubscriptionTier;
  features: FeatureAccess;
  isLoading: boolean;

  setTier: (tier: SubscriptionTier) => void;
  canUse: (feature: keyof FeatureAccess) => boolean;
  checkLimit: (currentCount: number, feature: keyof FeatureAccess) => boolean;
  upgradeTier: (tier: SubscriptionTier) => Promise<void>;
  loadSubscription: () => Promise<void>;
}

export const useSubscriptionStore = create<SubscriptionState>()(
  persist(
    (set, get) => ({
      subscription: null,
      tier: SubscriptionTier.FREE,
      features: getFeatureAccess(SubscriptionTier.FREE),
      isLoading: false,

      setTier: (tier: SubscriptionTier) => {
        const features = getFeatureAccess(tier);
        set({ tier, features });
      },

      canUse: (feature: keyof FeatureAccess) => {
        const { features } = get();
        const value = features[feature];
        return typeof value === 'boolean' ? value : value !== null;
      },

      checkLimit: (currentCount: number, feature: keyof FeatureAccess) => {
        const { features } = get();
        const limit = features[feature];
        if (typeof limit === 'number') return currentCount < limit;
        return limit === null; // null = unlimited
      },

      upgradeTier: async (tier: SubscriptionTier) => {
        const { tier: currentTier } = get();
        set({ isLoading: true });
        try {
          const now = new Date();
          const trialEndDate =
            currentTier === SubscriptionTier.FREE && tier === SubscriptionTier.PAID
              ? new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000)
              : null;

          const newSubscription: UserSubscription = {
            userId: get().subscription?.userId ?? 'current-user-id',
            tier,
            startDate: now,
            endDate: null,
            trialEndDate,
            autoRenew: true,
          };
          const features = getFeatureAccess(tier);
          set({ subscription: newSubscription, tier, features, isLoading: false });
        } catch (error) {
          set({ isLoading: false });
          throw error;
        }
      },

      loadSubscription: async () => {
        // Подписка уже в persist — просто синхронизируем features
        const { tier } = get();
        const features = getFeatureAccess(tier);
        set({ features });
      },
    }),
    {
      name: 'subscription-storage',
    }
  )
);
