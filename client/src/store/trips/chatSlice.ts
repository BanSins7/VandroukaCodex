/** Messages of the group chat and what the visitor has read. */
import { ApiError, api, getAccessToken, tryRefreshTokens } from "../../lib/apiClient";
import { countUnreadMessages } from "../../lib/tripUnread";
import { mapApiMessage, mergeGroupMessages } from "./mapping";
import { getIsGuest } from "./session";
import type { TripsSlice } from "./state";

export const createChatSlice: TripsSlice<
  | "fetchGroupMessages"
  | "loadMoreGroupMessages"
  | "prependGroupMessages"
  | "markChatRead"
  | "removeGroupMessage"
  | "addGroupMessage"
  | "updateGroupMessage"
  | "selectTripUnreadCount"
> = (set, get) => ({
  fetchGroupMessages: async (tripId) => {
    const isGuest = getIsGuest();
    if (isGuest) return;
    // Холодная перезагрузка дашборда поездки: persisted isAuthenticated=true,
    // но модульный access-токен в apiClient ещё не восстановлен initializeAuth.
    // Без этого фетч уйдёт без Authorization, упадёт на 401 и сообщения Алеси
    // не подтянутся. Принудительно дёргаем refresh-флоу, если токена нет.
    if (!getAccessToken()) {
      try { await tryRefreshTokens(); } catch { /* ignore — основной api.get сам попытается */ }
    }
    set((state) => ({
      trips: state.trips.map((t) =>
        t.id === tripId ? { ...t, groupMessagesLoading: true } : t
      ),
    }));
    try {
      const [res, readRes] = await Promise.all([
        api.get<{ items?: Record<string, unknown>[]; next_cursor?: string | null } | Record<string, unknown>[]>(
          `/trips/${tripId}/messages?limit=50`
        ),
        api.get<{ last_read_message_id?: string | null }>(`/trips/${tripId}/messages/read`).catch(() => ({
          last_read_message_id: null,
        })),
      ]);
      const msgs = Array.isArray(res) ? res : (res.items ?? []);
      const mapped = msgs.map((m) => mapApiMessage(m as Record<string, unknown>));
      const nextCursor = Array.isArray(res) ? null : (res.next_cursor ?? null);
      set((state) => ({
        trips: state.trips.map((t) =>
          t.id === tripId
            ? {
                ...t,
                groupMessages: mergeGroupMessages(mapped, t.groupMessages),
                chatNextCursor: nextCursor,
                chatHasMore: Boolean(nextCursor),
                lastReadMessageId: readRes.last_read_message_id ?? t.lastReadMessageId,
              }
            : t
        ),
      }));
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) return;
      console.error("[trips] fetchGroupMessages error:", err);
    } finally {
      set((state) => ({
        trips: state.trips.map((t) =>
          t.id === tripId ? { ...t, groupMessagesLoading: false } : t
        ),
      }));
    }
  },

  loadMoreGroupMessages: async (tripId) => {
    const isGuest = getIsGuest();
    if (isGuest) return false;
    const trip = get().trips.find((t) => t.id === tripId);
    if (!trip?.chatHasMore || !trip.chatNextCursor) return false;
    try {
      const res = await api.get<{ items?: Record<string, unknown>[]; next_cursor?: string | null }>(
        `/trips/${tripId}/messages?limit=50&cursor=${encodeURIComponent(trip.chatNextCursor)}`
      );
      const msgs = res.items ?? [];
      const mapped = msgs.map((m) => mapApiMessage(m as Record<string, unknown>));
      get().prependGroupMessages(tripId, mapped, res.next_cursor ?? null);
      return mapped.length > 0;
    } catch (err) {
      console.error("[trips] loadMoreGroupMessages error:", err);
      return false;
    }
  },

  prependGroupMessages: (tripId, messages, nextCursor) => {
    set((state) => ({
      trips: state.trips.map((t) => {
        if (t.id !== tripId) return t;
        const existingIds = new Set(t.groupMessages.map((m) => m.id));
        const fresh = messages.filter((m) => !existingIds.has(m.id));
        return {
          ...t,
          groupMessages: [...fresh, ...t.groupMessages],
          chatNextCursor: nextCursor,
          chatHasMore: Boolean(nextCursor),
        };
      }),
    }));
  },

  markChatRead: async (tripId, lastReadMessageId) => {
    const isGuest = getIsGuest();
    set((state) => ({
      trips: state.trips.map((t) =>
        t.id === tripId ? { ...t, lastReadMessageId } : t
      ),
    }));
    if (isGuest) return;
    try {
      await api.post(`/trips/${tripId}/messages/read`, {
        last_read_message_id: lastReadMessageId,
      });
    } catch (err) {
      console.error("[trips] markChatRead error:", err);
    }
  },

  removeGroupMessage: (tripId, messageId) => {
    set((state) => ({
      trips: state.trips.map((t) =>
        t.id === tripId
          ? {
              ...t,
              groupMessages: t.groupMessages.map((m) =>
                m.id === messageId
                  ? { ...m, text: "", type: "system" as const, deleted: true }
                  : m
              ),
            }
          : t
      ),
    }));
  },

  addGroupMessage: (tripId, message) => {
    set((state) => ({
      trips: state.trips.map((t) => {
        if (t.id !== tripId) return t;
        // Deduplicate by id — prevents double-add when both REST response and WS
        // broadcast deliver the same message for the sender.
        if (t.groupMessages.some((m) => m.id === message.id)) return t;
        return { ...t, groupMessages: [...t.groupMessages, message], updatedAt: new Date().toISOString() };
      }),
    }));
  },

  updateGroupMessage: (tripId, messageId, updates) => {
    set((state) => ({
      trips: state.trips.map((t) =>
        t.id === tripId
          ? {
              ...t,
              groupMessages: t.groupMessages.map((m) =>
                m.id === messageId ? { ...m, ...updates } : m
              ),
            }
          : t
      ),
    }));
  },

  selectTripUnreadCount: (tripId, userId) => {
    const trip = get().trips.find((t) => t.id === tripId);
    if (!trip) return 0;
    return countUnreadMessages(trip.groupMessages, trip.lastReadMessageId, userId);
  },
});
