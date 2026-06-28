export const DEFAULT_PROFILE_FIELDS = {
  cover: "",
  bio: "",
  homeCity: "",
  language: "",
  timezone: "",
} as const;

export const DEFAULT_PREFERENCES = {
  food: "",
  activityLevel: "Medium",
  pace: "Balanced",
  budgetStyle: "Balanced",
  transport: ["Train", "Bus", "Walking"],
  accessibility: "",
  packingNotes: "",
} as const;

export const DEFAULT_NOTIFICATIONS = {
  email: true,
  push: true,
  tripReminders: true,
  friendInvites: true,
  alesyaSuggestions: true,
} as const;

export const DEFAULT_PRIVACY = {
  profileVisibility: "Friends",
  sharedTripsVisibility: "Invite-only",
  friendDiscovery: true,
  analytics: true,
} as const;

export const DEFAULT_BILLING = {
  tier: "FREE",
  paymentMethod: "",
  invoices: [],
} as const;

export const DEFAULT_SECURITY = {
  googleConnected: false,
  sessions: [
    {
      id: "session-current",
      device: "Current browser",
      location: "Unknown",
      lastSeen: "Now",
      current: true,
    },
  ],
} as const;

export function buildRegistrationDefaults(name: string, email: string, avatar: string) {
  return {
    profile_json: {
      ...DEFAULT_PROFILE_FIELDS,
      name,
      email,
      avatar,
    },
    preferences_json: DEFAULT_PREFERENCES,
    notifications_json: DEFAULT_NOTIFICATIONS,
    privacy_json: DEFAULT_PRIVACY,
    billing_json: DEFAULT_BILLING,
    security_json: DEFAULT_SECURITY,
  };
}

export function mergeProfileSection<T extends Record<string, unknown>>(
  defaults: T,
  stored: Record<string, unknown> | null | undefined
): T {
  return { ...defaults, ...(stored ?? {}) } as T;
}
