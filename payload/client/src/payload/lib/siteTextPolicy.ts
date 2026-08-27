/**
 * Payload SiteTexts is for public/product copy only. Admin UI copy stays in the
 * bundled i18n resources so editors cannot accidentally break the CMS itself.
 *
 * The explicit list also hides rows that were imported before this policy was
 * introduced. The prefix check prevents future adminDashboard.* keys from being
 * synced or served even when new admin labels are added later.
 */
export const INTERNAL_SITE_TEXT_KEYS = [
  "adminDashboard.title",
  "adminDashboard.subtitle",
  "adminDashboard.loading",
  "adminDashboard.loadError",
  "adminDashboard.error",
  "adminDashboard.users",
  "adminDashboard.totalUsers",
  "adminDashboard.verifiedUsers",
  "adminDashboard.percentOfAll",
  "adminDashboard.bannedUsers",
  "adminDashboard.subscriptions",
  "adminDashboard.free",
  "adminDashboard.paidMonthly",
  "adminDashboard.escortMonthly",
  "adminDashboard.monthlyRevenue",
  "adminDashboard.content",
  "adminDashboard.trips",
  "adminDashboard.flagged",
  "adminDashboard.bookings",
  "adminDashboard.pendingBookings",
  "adminDashboard.chatMessages",
  "adminDashboard.quickActions",
  "adminDashboard.manageUsers",
  "adminDashboard.tripsLink",
  "adminDashboard.bookingsLink",
  "adminDashboard.moderateChats",
  "adminDashboard.blogPosts",
  "adminDashboard.analyticsError",
  "adminDashboard.subtitleLive",
  "adminDashboard.period",
  "adminDashboard.allTime",
  "adminDashboard.platform",
  "adminDashboard.newForPeriod",
  "adminDashboard.activePlaces",
  "adminDashboard.withPhotos",
  "adminDashboard.activityTimeline",
  "adminDashboard.messages",
  "adminDashboard.catalogByCategory",
  "adminDashboard.actionQueue",
  "adminDashboard.pendingBlog",
  "adminDashboard.openEscort",
  "adminDashboard.moderatedMessages",
  "adminDashboard.placesWithoutPhotos",
  "adminDashboard.productAnalytics",
  "adminDashboard.consentedVisitors",
  "adminDashboard.retentionPending",
  "adminDashboard.noData",
  "adminDashboard.tripsByType",
  "adminDashboard.bookingsByStatus",
  "adminDashboard.d1Retention",
  "adminDashboard.d7Retention",
  "adminDashboard.d30Retention",
  "adminDashboard.trafficSources",
  "adminDashboard.catalog",
  "adminDashboard.funnel.landing_page_viewed",
  "adminDashboard.funnel.signup_completed",
  "adminDashboard.funnel.onboarding_completed",
  "adminDashboard.funnel.trip_created",
  "adminDashboard.participants",
  "adminDashboard.championships",
  "adminDashboard.events",
  "adminDashboard.opportunities",
  "adminDashboard.jury",
  "adminDashboard.faq",
  "adminDashboard.operationsSubtitle",
  "adminDashboard.unspecified",
  "adminDashboard.quickSettings",
  "adminDashboard.quickTexts",
  "adminDashboard.quickPages",
  "adminDashboard.quickPageBlocks",
  "adminDashboard.quickMedia",
  "adminDashboard.quickEvents",
  "adminDashboard.quickBlog",
  "adminDashboard.quickCatalog",
  "adminDashboard.quickNews",
  "adminDashboard.quickUsers",
  "adminDashboard.quickTrips",
  "adminDashboard.quickModeration",
  "adminDashboard.quickEscort",
  "adminDashboard.quickPartners",
] as const;

const INTERNAL_SITE_TEXT_PREFIXES = ["adminDashboard."] as const;

export function isCmsEditableSiteTextKey(key: string) {
  return !INTERNAL_SITE_TEXT_PREFIXES.some((prefix) => key.startsWith(prefix));
}

export function hiddenSiteTextKeysForAccess(): string[] {
  return [...INTERNAL_SITE_TEXT_KEYS];
}
