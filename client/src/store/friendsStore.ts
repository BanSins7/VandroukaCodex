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

interface InvitePayload {
  token: string;
  inviterName: string;
  inviterEmail: string;
  inviterAvatar: string;
  createdAt: string;
}

interface FriendsStoreState {
  friends: FriendModel[];
  outgoingInvites: FriendInvite[];
  loadRemoteFriends: () => Promise<void>;
  addFriend: (friend: FriendModel) => void;
  removeFriend: (friendId: string) => void;
  createInviteLink: (origin: string, inviter: { name: string; email: string; avatar: string }) => Promise<FriendInvite>;
  acceptInvite: (encodedInvite: string) => Promise<{ ok: boolean; message: string; friend?: FriendModel }>;
}

const INITIAL_FRIENDS: FriendModel[] = [
  { id: "mila", name: "Mila Rossi", email: "mila@example.com", note: "Planning a trip to Rome", shared: 4, avatar: "MR", online: true },
  { id: "david", name: "David Chen", email: "david@example.com", note: "Recently visited Iceland", shared: 1, avatar: "DC" },
  { id: "sarah", name: "Sarah Jenkins", email: "sarah@example.com", note: "In Tokyo right now", shared: 0, avatar: "SJ", online: true },
  { id: "marcus", name: "Marcus Reed", email: "marcus@example.com", note: "Looking for travel inspo", shared: 2, avatar: "MR", away: true },
];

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

export const useFriendsStore = create<FriendsStoreState>()(
  persist(
    (set, get) => ({
      friends: INITIAL_FRIENDS,
      outgoingInvites: [],
      loadRemoteFriends: async () => {
        try {
          const remote = await api.get<FriendModel[]>("/friends");
          set({ friends: remote });
        } catch {
          // Local fallback keeps dashboard usable when backend is offline.
        }
      },
      addFriend: (friend) =>
        set((state) => {
          const exists = state.friends.some((current) => current.email === friend.email || current.inviteToken === friend.inviteToken);
          if (exists) return state;
          void api.post<FriendModel>("/friends", friend).catch(() => undefined);
          return { friends: [friend, ...state.friends] };
        }),
      removeFriend: (friendId) =>
        set((state) => {
          void api.delete(`/friends/${encodeURIComponent(friendId)}`).catch(() => undefined);
          return {
            friends: state.friends.filter((friend) => friend.id !== friendId),
          };
        }),
      createInviteLink: async (origin, inviter) => {
        try {
          const remote = await api.post<FriendInvite>("/friends/invites", { origin, inviter });
          set((state) => ({ outgoingInvites: [remote, ...state.outgoingInvites].slice(0, 10) }));
          return remote;
        } catch {
          // Fall through to offline local invite.
        }
        const payload: InvitePayload = {
          token: makeId("friend-invite"),
          inviterName: inviter.name.trim() || "Vandrouka traveler",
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
      acceptInvite: async (encodedInvite) => {
        try {
          const remote = await api.post<{ message: string; friend: FriendModel }>(
            `/friends/invites/${encodeURIComponent(encodedInvite)}/accept`,
          );
          get().addFriend(remote.friend);
          return { ok: true, message: remote.message, friend: remote.friend };
        } catch {
          // Fall through to legacy local invite parser.
        }
        try {
          const payload = decodeInvite(encodedInvite);
          if (!payload.token || !payload.inviterName) return { ok: false, message: "Invite link is invalid." };

          const existing = get().friends.find(
            (friend) => friend.inviteToken === payload.token || (payload.inviterEmail && friend.email === payload.inviterEmail),
          );
          if (existing) return { ok: true, message: `${existing.name} is already in friends.`, friend: existing };

          const friend: FriendModel = {
            id: `invite-${payload.token}`,
            name: payload.inviterName,
            email: payload.inviterEmail,
            note: "Added by invite link",
            shared: 0,
            avatar: payload.inviterAvatar || initials(payload.inviterName) || "VT",
            online: true,
            inviteToken: payload.token,
          };
          get().addFriend(friend);
          return { ok: true, message: `${friend.name} added to friends.`, friend };
        } catch {
          return { ok: false, message: "Invite link is invalid or expired." };
        }
      },
    }),
    {
      name: "vandrouka-friends-v1",
      version: 1,
    },
  ),
);
