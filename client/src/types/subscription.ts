// Subscription tiers
export enum SubscriptionTier {
  FREE = 'FREE',
  PAID = 'PAID',
  ESCORT = 'ESCORT',
}

// Subscription tier details
export interface TierFeatures {
  name: string;
  maxRoutePoints: number | null; // null = unlimited
  features: string[];
  color: string;
}

export const TIER_FEATURES: Record<SubscriptionTier, TierFeatures> = {
  [SubscriptionTier.FREE]: {
    name: 'Free',
    maxRoutePoints: 5,
    features: [
      'До 5 точек в маршруте',
      'Расчет бюджета',
      'Экспорт в PDF',
      'Базовая карта',
    ],
    color: '#6B7280',
  },
  [SubscriptionTier.PAID]: {
    name: 'Paid',
    maxRoutePoints: null,
    features: [
      'Безлимит точек в маршруте',
      'Личный кабинет организатора',
      'Групповой чат с AI-гидом',
      'Push-уведомления',
      'Приглашение участников',
      'История поездок',
      'Все функции Free',
    ],
    color: 'var(--c-brand)',
  },
  [SubscriptionTier.ESCORT]: {
    name: 'Escort',
    maxRoutePoints: null,
    features: [
      'Персональный план поездки',
      'Корректировки маршрута в пути',
      'Помощь с поиском транспорта и жилья',
      'Онлайн-сопровождение 24/7',
      'Персональный менеджер',
      'Приоритетная поддержка',
      'Все функции Paid',
    ],
    color: 'var(--c-brand)',
  },
};

// User subscription
export interface UserSubscription {
  userId: string;
  tier: SubscriptionTier;
  startDate: Date;
  endDate: Date | null; // null = lifetime
  trialEndDate: Date | null; // 7-day trial period
  autoRenew: boolean;
  paymentMethod?: string;
}

// Feature flags based on tier
export interface FeatureAccess {
  canCreateUnlimitedRoutes: boolean;
  canAccessGroupChat: boolean;
  canAccessAlesya: boolean;
  canInviteMembers: boolean;
  canExportPDF: boolean;
  canBookTickets: boolean;
  canBookHotels: boolean;
  canOrderTransfer: boolean;
  canAccessEscortSupport: boolean;
  maxRoutePoints: number | null;
}

// Get feature access based on tier
export function getFeatureAccess(tier: SubscriptionTier): FeatureAccess {
  switch (tier) {
    case SubscriptionTier.FREE:
      return {
        canCreateUnlimitedRoutes: false,
        canAccessGroupChat: false,
        canAccessAlesya: false,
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
        canAccessAlesya: true,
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
        canAccessAlesya: true,
        canInviteMembers: true,
        canExportPDF: true,
        canBookTickets: false,
        canBookHotels: false,
        canOrderTransfer: false,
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
