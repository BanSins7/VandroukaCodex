// Subscription tiers
export enum SubscriptionTier {
  FREE = 'FREE',
  PAID = 'PAID',
  ESCORT = 'ESCORT',
}

// Subscription tier details
export interface TierFeatures {
  name: string;
  price: number;
  currency: string;
  maxRoutePoints: number | null; // null = unlimited
  features: string[];
  color: string;
}

export const TIER_FEATURES: Record<SubscriptionTier, TierFeatures> = {
  [SubscriptionTier.FREE]: {
    name: 'Free',
    price: 0,
    currency: 'EUR',
    maxRoutePoints: 5,
    features: [
      'plans.up5points',
      'plans.budgetCalc',
      'plans.pdfExport',
      'plans.basicMap',
    ],
    color: '#6B7280',
  },
  [SubscriptionTier.PAID]: {
    name: 'Paid',
    price: 13,
    currency: 'EUR',
    maxRoutePoints: null,
    features: [
      'plans.unlimitedRoutesLite',
      'plans.organizerDashboard',
      'plans.groupChatAI',
      'plans.pushNotifications',
      'plans.inviteMembers',
      'plans.tripHistory',
      'plans.allFreeFeatures',
    ],
    color: '#2563EB',
  },
  [SubscriptionTier.ESCORT]: {
    name: 'Escort',
    price: 33,
    currency: 'EUR',
    maxRoutePoints: null,
    features: [
      'plans.ticketBooking',
      'plans.hotelBooking',
      'plans.transferBooking',
      'plans.online247',
      'plans.personalManager',
      'plans.prioritySupportKey',
      'plans.allPaidFeatures',
    ],
    color: '#8B5CF6',
  },
};

// User subscription
export interface UserSubscription {
  userId: string;
  tier: SubscriptionTier;
  startDate: Date;
  endDate: Date | null; // null = lifetime
  autoRenew: boolean;
  paymentMethod?: string;
}

// Feature flags based on tier
export interface FeatureAccess {
  canCreateUnlimitedRoutes: boolean;
  canAccessGroupChat: boolean;
  canInviteMembers: boolean;
  canExportPDF: boolean;
  canBookTickets: boolean;
  canBookHotels: boolean;
  canOrderTransfer: boolean;
  canAccessEscortSupport: boolean;
  maxRoutePoints: number | null;
}

// Check if subscription gating should be disabled
const isDevMode =
  typeof window !== 'undefined'
    ? !!(window as any).localStorage?.getItem('__sub_dev')
    : process.env.NEXT_PUBLIC_SUBSCRIPTION_MODE === 'development';

// Full access (all ESCORT features) — used in dev mode
const fullAccess: FeatureAccess = {
  canCreateUnlimitedRoutes: true,
  canAccessGroupChat: true,
  canInviteMembers: true,
  canExportPDF: true,
  canBookTickets: true,
  canBookHotels: true,
  canOrderTransfer: true,
  canAccessEscortSupport: true,
  maxRoutePoints: null,
};

// Get feature access based on tier
export function getFeatureAccess(tier: SubscriptionTier): FeatureAccess {
  if (isDevMode) return fullAccess;
  switch (tier) {
    case SubscriptionTier.FREE:
      return {
        canCreateUnlimitedRoutes: false,
        canAccessGroupChat: false,
        canInviteMembers: false,
        canExportPDF: true,
        canBookTickets: false,
        canBookHotels: false,
        canOrderTransfer: false,
        canAccessEscortSupport: false,
        maxRoutePoints: 5,
      };
    case SubscriptionTier.PAID:
      return {
        canCreateUnlimitedRoutes: true,
        canAccessGroupChat: true,
        canInviteMembers: true,
        canExportPDF: true,
        canBookTickets: false,
        canBookHotels: false,
        canOrderTransfer: false,
        canAccessEscortSupport: false,
        maxRoutePoints: null,
      };
    case SubscriptionTier.ESCORT:
      return {
        canCreateUnlimitedRoutes: true,
        canAccessGroupChat: true,
        canInviteMembers: true,
        canExportPDF: true,
        canBookTickets: true,
        canBookHotels: true,
        canOrderTransfer: true,
        canAccessEscortSupport: true,
        maxRoutePoints: null,
      };
  }
}

// Check if user can perform action
export function canPerformAction(
  tier: SubscriptionTier,
  action: keyof FeatureAccess
): boolean {
  const access = getFeatureAccess(tier);
  return access[action] as boolean;
}

// Payment options
export enum PaymentType {
  FULL = 'FULL', // One person pays for everyone
  SPLIT = 'SPLIT', // Each person pays for themselves
}

export interface PaymentOption {
  type: PaymentType;
  totalAmount: number;
  perPersonAmount: number;
  participants: number;
}

// Calculate payment
export function calculatePayment(
  tier: SubscriptionTier,
  participants: number,
  paymentType: PaymentType
): PaymentOption {
  const tierInfo = TIER_FEATURES[tier];
  const perPersonAmount = tierInfo.price;
  const totalAmount = perPersonAmount * participants;

  return {
    type: paymentType,
    totalAmount: paymentType === PaymentType.FULL ? totalAmount : perPersonAmount,
    perPersonAmount,
    participants,
  };
}
