/** Members, invitations, preferences and live locations. */
import { api } from "../../lib/apiClient";
import { getIsGuest } from "./session";
import type { TripsSlice } from "./state";

export const createMembersSlice: TripsSlice<
  | "removeMember"
  | "removePendingInvite"
  | "sendInvites"
  | "createInviteLink"
  | "updateMemberPreferences"
  | "setLiveLocation"
  | "removeLiveLocation"
  | "setLiveLocations"
> = (set, get) => ({
  removeMember: async (tripId, memberId) => {
    const isGuest = getIsGuest();
    if (!isGuest) {
      await api.delete(`/trips/${tripId}/members/${memberId}`);
    }
    set((state) => ({
      trips: state.trips.map((t) =>
        t.id === tripId
          ? {
              ...t,
              members: (t.members ?? []).filter((m) => m.id !== memberId),
              participantIds: t.participantIds.filter((id) => id !== memberId),
            }
          : t
      ),
    }));
  },

  removePendingInvite: async (tripId, inviteIdOrEmail) => {
    const isGuest = getIsGuest();
    if (!isGuest) {
      const trip = get().getTripById(tripId);
      const invite = trip?.pendingInvites.find(
        (candidate) => candidate.id === inviteIdOrEmail || candidate.email === inviteIdOrEmail
      );
      if (invite?.id) {
        await api.post(`/trips/${tripId}/invites/${encodeURIComponent(invite.id)}/revoke`, {});
      } else {
        await api.delete(`/trips/${tripId}/invites/${encodeURIComponent(inviteIdOrEmail)}`);
      }
    }
    set((state) => ({
      trips: state.trips.map((t) =>
        t.id === tripId
          ? {
              ...t,
              pendingInvites: (t.pendingInvites ?? []).map((invite) =>
                invite.id === inviteIdOrEmail || invite.email === inviteIdOrEmail
                  ? { ...invite, status: "revoked" as const, updatedAt: new Date().toISOString() }
                  : invite
              ),
            }
          : t
      ),
    }));
  },

  sendInvites: async (tripId, emails) => {
    const isGuest = getIsGuest();
    if (isGuest) {
      return;
    }
    const results = await api.post<{ results: Array<{ id: string; email: string | null; status: string; expiresAt?: string }> }>(
      `/trips/${tripId}/invite`,
      { emails }
    );
    const failed = results.results.filter((result) => result.status === "delivery_failed");
    await get().syncTrip(tripId);
    if (failed.length > 0) {
      throw new Error(`Invite delivery failed for ${failed.map((result) => result.email).join(", ")}`);
    }
    return;
  },

  createInviteLink: async (tripId) => {
    const result = await api.post<{ url: string }>(`/trips/${tripId}/invite-link`, {});
    await get().syncTrip(tripId);
    return result.url;
  },

  updateMemberPreferences: (tripId, memberId, preferences) => {
    set((state) => ({
      trips: state.trips.map((t) =>
        t.id === tripId
          ? {
              ...t,
              members: t.members.map((m) =>
                m.id === memberId ? { ...m, preferences } : m
              ),
            }
          : t
      ),
    }));
  },

  setLiveLocation: (tripId, loc) => {
    set((state) => ({
      trips: state.trips.map((t) => {
        if (t.id !== tripId) return t;
        const locs = (t.liveLocations ?? []).filter((l) => l.userId !== loc.userId);
        return { ...t, liveLocations: [...locs, loc] };
      }),
    }));
  },

  removeLiveLocation: (tripId, userId) => {
    set((state) => ({
      trips: state.trips.map((t) =>
        t.id === tripId
          ? { ...t, liveLocations: (t.liveLocations ?? []).filter((l) => l.userId !== userId) }
          : t
      ),
    }));
  },

  setLiveLocations: (tripId, locs) => {
    set((state) => ({
      trips: state.trips.map((t) => (t.id === tripId ? { ...t, liveLocations: locs } : t)),
    }));
  },
});
