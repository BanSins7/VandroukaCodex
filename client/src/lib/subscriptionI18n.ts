import type { TFunction } from "i18next";
import { SubscriptionTier } from "@/types/subscription";

const TIER_KEYS: Record<SubscriptionTier, "free" | "paid" | "escort"> = {
  [SubscriptionTier.FREE]: "free",
  [SubscriptionTier.PAID]: "paid",
  [SubscriptionTier.ESCORT]: "escort",
};

export function subscriptionTierKey(tier: SubscriptionTier) {
  return TIER_KEYS[tier];
}

export function subscriptionTierName(t: TFunction, tier: SubscriptionTier) {
  return t(`subscription.tiers.${subscriptionTierKey(tier)}`);
}

export function subscriptionTierBenefits(t: TFunction, tier: SubscriptionTier): string[] {
  const benefits = t(`subscription.tierBenefits.${subscriptionTierKey(tier)}`, { returnObjects: true });
  return Array.isArray(benefits) ? benefits.map(String) : [];
}
