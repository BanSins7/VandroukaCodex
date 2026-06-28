import { create } from "zustand";
import { persist } from "zustand/middleware";
import { api } from "@/lib/apiClient";
import { SubscriptionTier } from "@/types/subscription";

export type ProfileSection =
  | "overview"
  | "edit"
  | "preferences"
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
  language: string;
  timezone: string;
}

export interface TravelPreferences {
  food: string;
  activityLevel: "Low" | "Medium" | "High";
  pace: "Relaxed" | "Balanced" | "Packed";
  budgetStyle: "Saver" | "Balanced" | "Premium";
  transport: string[];
  accessibility: string;
  packingNotes: string;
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
  preferences: TravelPreferences;
  security: SecuritySettings;
  billing: BillingSettings;
  notifications: NotificationSettings;
  privacy: PrivacySettings;
  supportTickets: Array<{ id: string; type: string; message: string; createdAt: string; status: "Open" | "Resolved" }>;
  deletedAt: string | null;
  loadRemoteProfile: () => Promise<void>;
  updateProfile: (profile: Partial<ProfileData>) => void;
  updatePreferences: (preferences: Partial<TravelPreferences>) => void;
  updateSecurity: (security: Partial<SecuritySettings>) => void;
  updateBilling: (billing: Partial<BillingSettings>) => void;
  updateNotifications: (notifications: Partial<NotificationSettings>) => void;
  updatePrivacy: (privacy: Partial<PrivacySettings>) => void;
  revokeSession: (sessionId: string) => void;
  submitSupportTicket: (type: string, message: string) => void;
  exportData: () => string;
  resetLocalProfile: () => void;
  markDeleted: () => void;
}

const DEFAULT_PROFILE: ProfileData = {
  name: "Alex Wander",
  email: "alex.wander@example.com",
  avatar: "https://images.unsplash.com/photo-1500648767791-00dcc994a43e?auto=format&fit=crop&w=300&q=80",
  cover: "https://images.unsplash.com/photo-1500530855697-b586d89ba3ee?auto=format&fit=crop&w=1800&q=85",
  bio: "Curious traveler building thoughtful routes, slow mornings, and clean group plans.",
  homeCity: "Saint Petersburg, RU",
  language: "English",
  timezone: "Europe/Warsaw",
};

const DEFAULT_PREFERENCES: TravelPreferences = {
  food: "Vegetarian, no gluten",
  activityLevel: "Medium",
  pace: "Balanced",
  budgetStyle: "Balanced",
  transport: ["Train", "Bus", "Walking"],
  accessibility: "Avoid long stairs when possible.",
  packingNotes: "Light rain shell, power bank, small first-aid kit.",
};

const DEFAULT_SECURITY: SecuritySettings = {
  emailVerified: true,
  googleConnected: false,
  sessions: [
    { id: "session-current", device: "Current browser", location: "Warsaw, PL", lastSeen: "Now", current: true },
    { id: "session-phone", device: "iPhone", location: "Saint Petersburg, RU", lastSeen: "2 days ago" },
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

const defaults = {
  profile: DEFAULT_PROFILE,
  preferences: DEFAULT_PREFERENCES,
  security: DEFAULT_SECURITY,
  billing: DEFAULT_BILLING,
  notifications: DEFAULT_NOTIFICATIONS,
  privacy: DEFAULT_PRIVACY,
  supportTickets: [],
  deletedAt: null,
};

type RemoteProfilePayload = Partial<Pick<
  ProfileStoreState,
  "profile" | "preferences" | "security" | "billing" | "notifications" | "privacy" | "supportTickets" | "deletedAt"
>>;

function syncRemote(payload: RemoteProfilePayload) {
  void api.patch("/profile", payload).catch(() => undefined);
}

export const useProfileStore = create<ProfileStoreState>()(
  persist(
    (set, get) => ({
      ...defaults,
      loadRemoteProfile: async () => {
        try {
          const remote = await api.get<RemoteProfilePayload>("/profile");
          set((state) => ({
            profile: { ...state.profile, ...(remote.profile ?? {}) },
            preferences: { ...state.preferences, ...(remote.preferences ?? {}) },
            security: { ...state.security, ...(remote.security ?? {}) },
            billing: { ...state.billing, ...(remote.billing ?? {}) },
            notifications: { ...state.notifications, ...(remote.notifications ?? {}) },
            privacy: { ...state.privacy, ...(remote.privacy ?? {}) },
            supportTickets: remote.supportTickets ?? state.supportTickets,
            deletedAt: remote.deletedAt ?? state.deletedAt,
          }));
        } catch {
          // Local profile remains source when backend is offline.
        }
      },
      updateProfile: (profile) => set((state) => {
        const next = { profile: { ...state.profile, ...profile }, deletedAt: null };
        syncRemote(next);
        return next;
      }),
      updatePreferences: (preferences) => set((state) => {
        const next = { preferences: { ...state.preferences, ...preferences } };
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
            preferences: state.preferences,
            billing: state.billing,
            notifications: state.notifications,
            privacy: state.privacy,
            supportTickets: state.supportTickets,
          },
          null,
          2,
        );
      },
      resetLocalProfile: () => {
        syncRemote(defaults);
        set(defaults);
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
