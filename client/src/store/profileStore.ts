import { create } from "zustand";
import { persist } from "zustand/middleware";
import { api } from "@/lib/apiClient";
import { SubscriptionTier } from "@/types/subscription";
import { isSupportedLocale, type AppLocale } from "@/i18n/locales";

export type ProfileSection =
  | "overview"
  | "edit"
  | "security"
  | "billing"
  | "notifications"
  | "privacy"
  | "support"
  | "danger";

export interface ProfileData {
  name: string;
  email: string;
  avatar: string;
  cover: string;
  bio: string;
  homeCity: string;
  language: AppLocale | "";
  timezone: string;
}

export interface SecuritySettings {
  emailVerified: boolean;
  googleConnected: boolean;
  sessions: Array<{ id: string; device: string; location: string; lastSeen: string; current?: boolean }>;
}

export interface BillingSettings {
  tier: SubscriptionTier;
  paymentMethod: string;
  invoices: Array<{ id: string; date: string; amount: string; status: "Paid" | "Open" }>;
}

export interface NotificationSettings {
  email: boolean;
  push: boolean;
  tripReminders: boolean;
  friendInvites: boolean;
  alesyaSuggestions: boolean;
}

export interface PrivacySettings {
  profileVisibility: "Public" | "Friends" | "Private";
  sharedTripsVisibility: "Friends" | "Invite-only" | "Private";
  friendDiscovery: boolean;
  analytics: boolean;
}

interface ProfileStoreState {
  profile: ProfileData;
  security: SecuritySettings;
  billing: BillingSettings;
  notifications: NotificationSettings;
  privacy: PrivacySettings;
  profileComplete: boolean;
  onboardingStep: number;
  supportTickets: Array<{ id: string; type: string; message: string; createdAt: string; status: "Open" | "Resolved" }>;
  deletedAt: string | null;
  loadRemoteProfile: () => Promise<void>;
  setLanguage: (language: AppLocale) => Promise<boolean>;
  updateProfile: (profile: Partial<ProfileData>) => void;
  updateSecurity: (security: Partial<SecuritySettings>) => void;
  updateBilling: (billing: Partial<BillingSettings>) => void;
  updateNotifications: (notifications: Partial<NotificationSettings>) => void;
  updatePrivacy: (privacy: Partial<PrivacySettings>) => void;
  revokeSession: (sessionId: string) => void;
  submitSupportTicket: (type: string, message: string) => void;
  exportData: () => string;
  exportRemoteProfile: () => Promise<string>;
  resetLocalProfile: () => void;
  resetRemoteProfile: () => Promise<void>;
  markDeleted: () => void;
}

const EMPTY_PROFILE: ProfileData = {
  name: "",
  email: "",
  avatar: "",
  cover: "",
  bio: "",
  homeCity: "",
  language: "",
  timezone: typeof Intl !== "undefined" ? Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC" : "UTC",
};

const EMPTY_SECURITY: SecuritySettings = {
  emailVerified: false,
  googleConnected: false,
  sessions: [
    { id: "session-current", device: "Current browser", location: "Unknown", lastSeen: "Now", current: true },
  ],
};

const DEFAULT_BILLING: BillingSettings = {
  tier: SubscriptionTier.FREE,
  paymentMethod: "",
  invoices: [],
};

const DEFAULT_NOTIFICATIONS: NotificationSettings = {
  email: true,
  push: true,
  tripReminders: true,
  friendInvites: true,
  alesyaSuggestions: true,
};

const DEFAULT_PRIVACY: PrivacySettings = {
  profileVisibility: "Friends",
  sharedTripsVisibility: "Invite-only",
  friendDiscovery: true,
  analytics: true,
};

function makeId(prefix: string) {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) return `${prefix}-${crypto.randomUUID()}`;
  return `${prefix}-${Date.now()}`;
}

function normalizeSubscriptionTier(tier: unknown): SubscriptionTier {
  if (typeof tier === "string") {
    const normalized = tier.toUpperCase();
    if (normalized in SubscriptionTier) return normalized as SubscriptionTier;
  }
  return SubscriptionTier.FREE;
}

function normalizeRemotePayload(remote: RemoteProfilePayload): RemoteProfilePayload {
  const remoteLanguage = remote.profile?.language;
  const profile: ProfileData | undefined = remote.profile
    ? {
        ...remote.profile,
        language: isSupportedLocale(remoteLanguage) ? remoteLanguage : "",
      }
    : remote.profile;
  const billing = remote.billing
    ? { ...remote.billing, tier: normalizeSubscriptionTier(remote.billing.tier) }
    : remote.billing;
  const security = remote.security
    ? { ...remote.security, sessions: Array.isArray(remote.security.sessions) ? remote.security.sessions : EMPTY_SECURITY.sessions }
    : remote.security;
  return { ...remote, profile, billing, security };
}

const defaults = {
  profile: EMPTY_PROFILE,
  security: EMPTY_SECURITY,
  billing: DEFAULT_BILLING,
  notifications: DEFAULT_NOTIFICATIONS,
  privacy: DEFAULT_PRIVACY,
  profileComplete: false,
  onboardingStep: 0,
  supportTickets: [],
  deletedAt: null,
};

type RemoteProfilePayload = Partial<Pick<
  ProfileStoreState,
  "profile" | "security" | "billing" | "notifications" | "privacy" | "supportTickets" | "deletedAt" | "profileComplete" | "onboardingStep"
>>;

function syncRemote(payload: RemoteProfilePayload) {
  void api.patch("/profile", payload).catch(() => undefined);
}

let languageSyncQueue: Promise<void> = Promise.resolve();

function syncRemoteLanguage(language: AppLocale): Promise<boolean> {
  let result = false;
  languageSyncQueue = languageSyncQueue
    .catch(() => undefined)
    .then(async () => {
      try {
        await api.patch("/profile", { profile: { language } });
        result = true;
      } catch {
        result = false;
      }
    });
  return languageSyncQueue.then(() => result);
}

export const useProfileStore = create<ProfileStoreState>()(
  persist(
    (set, get) => ({
      ...defaults,
      loadRemoteProfile: async () => {
        try {
          const remote = normalizeRemotePayload(await api.get<RemoteProfilePayload>("/profile"));
          set((state) => ({
            profile: { ...state.profile, ...(remote.profile ?? {}) },
            security: { ...state.security, ...(remote.security ?? {}) },
            billing: { ...state.billing, ...(remote.billing ?? {}) },
            notifications: { ...state.notifications, ...(remote.notifications ?? {}) },
            privacy: { ...state.privacy, ...(remote.privacy ?? {}) },
            supportTickets: remote.supportTickets ?? state.supportTickets,
            deletedAt: remote.deletedAt ?? state.deletedAt,
            profileComplete: remote.profileComplete ?? state.profileComplete,
            onboardingStep: remote.onboardingStep ?? state.onboardingStep,
          }));
          const remoteAvatar =
            typeof remote.profile?.avatar === "string" && remote.profile.avatar
              ? remote.profile.avatar
              : undefined;
          const { useAuthStore } = await import("./authStore");
          const authState = useAuthStore.getState();
          if (authState.user && !authState.isGuest) {
            useAuthStore.setState({
              user: {
                ...authState.user,
                avatar: remoteAvatar ?? authState.user.avatar,
                profileComplete: remote.profileComplete ?? authState.user.profileComplete,
                onboardingStep: remote.onboardingStep ?? authState.user.onboardingStep,
              },
            });
          }
        } catch {
          // Local profile remains source when backend is offline.
        }
      },
      setLanguage: async (language) => {
        set((state) => ({
          profile: { ...state.profile, language },
          deletedAt: null,
        }));
        return syncRemoteLanguage(language);
      },
      updateProfile: (profile) => set((state) => {
        const next = { profile: { ...state.profile, ...profile }, deletedAt: null };
        syncRemote(next);
        return next;
      }),
      updateSecurity: (security) => set((state) => {
        const next = { security: { ...state.security, ...security } };
        syncRemote(next);
        return next;
      }),
      updateBilling: (billing) => set((state) => {
        const next = { billing: { ...state.billing, ...billing } };
        syncRemote(next);
        return next;
      }),
      updateNotifications: (notifications) => set((state) => {
        const next = { notifications: { ...state.notifications, ...notifications } };
        syncRemote(next);
        return next;
      }),
      updatePrivacy: (privacy) => set((state) => {
        const next = { privacy: { ...state.privacy, ...privacy } };
        syncRemote(next);
        return next;
      }),
      revokeSession: (sessionId) =>
        set((state) => {
          const security = {
            ...state.security,
            sessions: state.security.sessions.filter((session) => session.id !== sessionId || session.current),
          };
          syncRemote({ security });
          return { security };
        }),
      submitSupportTicket: (type, message) =>
        set((state) => ({
          supportTickets: (() => {
            const tickets: ProfileStoreState["supportTickets"] = [
              {
                id: makeId("ticket"),
                type,
                message,
                createdAt: new Date().toISOString(),
                status: "Open",
              },
              ...state.supportTickets,
            ];
            syncRemote({ supportTickets: tickets });
            return tickets;
          })(),
        })),
      exportData: () => {
        const state = get();
        return JSON.stringify(
          {
            profile: state.profile,
            billing: state.billing,
            notifications: state.notifications,
            privacy: state.privacy,
            supportTickets: state.supportTickets,
          },
          null,
          2,
        );
      },
      exportRemoteProfile: async () => {
        try {
          const remote = await api.get<Record<string, unknown>>("/profile/export");
          return JSON.stringify(remote, null, 2);
        } catch {
          return get().exportData();
        }
      },
      resetLocalProfile: () => {
        syncRemote(defaults);
        set(defaults);
      },
      resetRemoteProfile: async () => {
        try {
          const remote = await api.post<RemoteProfilePayload>("/profile/reset");
          set((state) => ({
            profile: { ...state.profile, ...(remote.profile ?? {}) },
            security: { ...state.security, ...(remote.security ?? {}) },
            billing: { ...state.billing, ...(remote.billing ?? {}) },
            notifications: { ...state.notifications, ...(remote.notifications ?? {}) },
            privacy: { ...state.privacy, ...(remote.privacy ?? {}) },
            supportTickets: remote.supportTickets ?? [],
            deletedAt: remote.deletedAt ?? null,
          }));
        } catch {
          get().resetLocalProfile();
        }
      },
      markDeleted: () => {
        const deletedAt = new Date().toISOString();
        syncRemote({ ...defaults, deletedAt });
        set({ ...defaults, deletedAt });
      },
    }),
    {
      name: "vandrouka-profile-v1",
      version: 1,
    },
  ),
);
