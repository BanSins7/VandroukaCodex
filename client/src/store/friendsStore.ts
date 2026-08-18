import { create } from "zustand";
import { persist } from "zustand/middleware";
import { api } from "@/lib/apiClient";

export interface FriendModel {
  id: string;
  name: string;
  email: string;
  note: string;
  shared: number;
  avatar: string;
  online?: boolean;
  away?: boolean;
  inviteToken?: string;
}

export interface FriendInvite {
  token: string;
  inviterName: string;
  inviterEmail: string;
  inviterAvatar: string;
  url: string;
  createdAt: string;
}

export interface FriendRequest {
  token: string;
  inviterId: string;
  inviterName: string;
  inviterEmail: string;
  inviterAvatar: string;
  inviteeEmail: string;
  createdAt: string;
  expiresAt: string;
}

interface InvitePayload {
  token: string;
  inviterName: string;
  inviterEmail: string;
  inviterAvatar: string;
  createdAt: string;
}

export type AcceptInviteResult =
  | { ok: true; code: "remote" | "already" | "added"; friend: FriendModel; message?: string }
  | { ok: false; code: "invalid" | "expired"; message?: string };

interface FriendsStoreState {
  friends: FriendModel[];
  outgoingInvites: FriendInvite[];
  incomingRequests: FriendRequest[];
  loadRemoteFriends: () => Promise<void>;
  removeFriend: (friendId: string) => void;
  sendFriendRequest: (email: string) => Promise<void>;
  acceptFriendRequest: (token: string) => Promise<FriendModel | null>;
  declineFriendRequest: (token: string) => Promise<void>;
  createInviteLink: (origin: string, inviter: { name: string; email: string; avatar: string }) => Promise<FriendInvite>;
  previewInvite: (encodedInvite: string) => Promise<FriendRequest | null>;
  acceptInvite: (encodedInvite: string) => Promise<AcceptInviteResult>;
  declineInvite: (encodedInvite: string) => Promise<void>;
}

function makeId(prefix: string) {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) return `${prefix}-${crypto.randomUUID()}`;
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

function encodeInvite(payload: InvitePayload) {
  return btoa(encodeURIComponent(JSON.stringify(payload))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function decodeInvite(value: string): InvitePayload {
  const normalized = value.replace(/-/g, "+").replace(/_/g, "/");
  const padded = normalized.padEnd(normalized.length + ((4 - (normalized.length % 4)) % 4), "=");
  return JSON.parse(decodeURIComponent(atob(padded))) as InvitePayload;
}

function initials(name: string) {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]?.toUpperCase()).join("");
}

function addLocalFriend(friends: FriendModel[], friend: FriendModel): FriendModel[] {
  const exists = friends.some((current) => current.id === friend.id || current.email.toLowerCase() === friend.email.toLowerCase());
  return exists ? friends : [friend, ...friends];
}

export const useFriendsStore = create<FriendsStoreState>()(
  persist(
    (set, get) => ({
      friends: [],
      outgoingInvites: [],
      incomingRequests: [],
      loadRemoteFriends: async () => {
        try {
          const [remote, invites, requests] = await Promise.all([
            api.get<FriendModel[]>("/friends"),
            api.get<FriendInvite[]>("/friends/invites"),
            api.get<FriendRequest[]>("/friends/requests"),
          ]);
          set({ friends: remote, outgoingInvites: invites, incomingRequests: requests });
        } catch {
          // Keep the last known state during a transient backend failure.
        }
      },
      removeFriend: (friendId) =>
        set((state) => {
          void api.delete(`/friends/${encodeURIComponent(friendId)}`).catch(() => undefined);
          return { friends: state.friends.filter((friend) => friend.id !== friendId) };
        }),
      sendFriendRequest: async (email) => {
        await api.post("/friends/requests", { email: email.trim().toLowerCase() });
        // Do not add the recipient to friends before they explicitly accept.
      },
      acceptFriendRequest: async (token) => {
        const response = await api.post<{ friend: FriendModel | null }>(
          `/friends/requests/${encodeURIComponent(token)}/accept`,
          {},
        );
        set((state) => ({
          friends: response.friend ? addLocalFriend(state.friends, response.friend) : state.friends,
          incomingRequests: state.incomingRequests.filter((request) => request.token !== token),
        }));
        return response.friend;
      },
      declineFriendRequest: async (token) => {
        await api.post(`/friends/requests/${encodeURIComponent(token)}/decline`, {});
        set((state) => ({ incomingRequests: state.incomingRequests.filter((request) => request.token !== token) }));
      },
      createInviteLink: async (origin, inviter) => {
        try {
          const remote = await api.post<FriendInvite>("/friends/invites", { origin });
          set((state) => ({ outgoingInvites: [remote, ...state.outgoingInvites].slice(0, 10) }));
          return remote;
        } catch {
          // Offline-only fallback. The server path always uses the authenticated
          // profile and cannot be spoofed by client-provided names/avatars.
        }
        const payload: InvitePayload = {
          token: makeId("friend-invite"),
          inviterName: inviter.name.trim() || "BELTRIP traveler",
          inviterEmail: inviter.email.trim() || "traveler@vandrouka.local",
          inviterAvatar: inviter.avatar || initials(inviter.name) || "VT",
          createdAt: new Date().toISOString(),
        };
        const encoded = encodeInvite(payload);
        const url = `${origin.replace(/\/$/, "")}/dashboard/friends?invite=${encoded}`;
        const invite: FriendInvite = { ...payload, url };
        set((state) => ({ outgoingInvites: [invite, ...state.outgoingInvites].slice(0, 10) }));
        return invite;
      },
      previewInvite: async (encodedInvite) => {
        try {
          return await api.get<FriendRequest>(`/friends/invites/${encodeURIComponent(encodedInvite)}`);
        } catch {
          try {
            const payload = decodeInvite(encodedInvite);
            if (!payload.token || !payload.inviterName) return null;
            return {
              token: encodedInvite,
              inviterId: `legacy-${payload.token}`,
              inviterName: payload.inviterName,
              inviterEmail: payload.inviterEmail,
              inviterAvatar: payload.inviterAvatar || initials(payload.inviterName) || "VT",
              inviteeEmail: "",
              createdAt: payload.createdAt,
              expiresAt: new Date(Date.parse(payload.createdAt) + 30 * 24 * 60 * 60 * 1000).toISOString(),
            };
          } catch {
            return null;
          }
        }
      },
      acceptInvite: async (encodedInvite) => {
        try {
          const remote = await api.post<{ message: string; friend: FriendModel }>(
            `/friends/invites/${encodeURIComponent(encodedInvite)}/accept`,
            {},
          );
          set((state) => ({ friends: addLocalFriend(state.friends, remote.friend) }));
          return { ok: true, code: "remote", friend: remote.friend, message: remote.message };
        } catch {
          // Fall through to the legacy local invite parser only for old offline links.
        }
        try {
          const payload = decodeInvite(encodedInvite);
          if (!payload.token || !payload.inviterName) return { ok: false, code: "invalid" };

          const existing = get().friends.find(
            (friend) => friend.inviteToken === payload.token || (payload.inviterEmail && friend.email === payload.inviterEmail),
          );
          if (existing) return { ok: true, code: "already", friend: existing };

          const friend: FriendModel = {
            id: `invite-${payload.token}`,
            name: payload.inviterName,
            email: payload.inviterEmail,
            note: "Travel buddy",
            shared: 0,
            avatar: payload.inviterAvatar || initials(payload.inviterName) || "VT",
            online: true,
            inviteToken: payload.token,
          };
          set((state) => ({ friends: addLocalFriend(state.friends, friend) }));
          return { ok: true, code: "added", friend };
        } catch {
          return { ok: false, code: "expired" };
        }
      },
      declineInvite: async (encodedInvite) => {
        try {
          await api.post(`/friends/invites/${encodeURIComponent(encodedInvite)}/decline`, {});
        } catch {
          // Legacy/offline invite links have no server record to decline. Closing
          // the link is sufficient and does not create a local friendship.
        }
      },
    }),
    {
      name: "vandrouka-friends-v1",
      version: 1,
    },
  ),
);
