"use client";

import { useEffect, useRef, useCallback, useState } from "react";
import { getAccessToken } from "../lib/apiClient";
import { useTripsStore, type TripTask } from "../store/tripsStore";
import { useAuthStore } from "../store/authStore";
import { api } from "../lib/apiClient";

import { getPublicWsUrl } from "../lib/backendUrl";

function getWsUrl(): string {
  return getPublicWsUrl();
}

interface OnlineUser {
  userId: string;
  userName: string;
}

interface TypingUser {
  userId: string;
  userName: string;
}

function mapTaskRow(r: any): TripTask {
  return {
    id: r.id,
    tripId: r.trip_id,
    title: r.title,
    description: r.description ?? "",
    assigneeId: r.assignee_id ?? null,
    assigneeName: r.assignee_name ?? null,
    createdBy: r.created_by,
    completed: r.completed,
    completedAt: r.completed_at ?? null,
    completedBy: r.completed_by ?? null,
    position: r.position ?? 0,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

export function useGroupChat(tripId: string | null, currentUserId: string) {
  const ws = useRef<WebSocket | null>(null);
  const reconnectTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const tripIdRef = useRef(tripId);
  const currentUserIdRef = useRef(currentUserId);
  const [onlineUsers, setOnlineUsers] = useState<OnlineUser[]>([]);
  const [typingUsers, setTypingUsers] = useState<TypingUser[]>([]);
  const [connected, setConnected] = useState(false);

  const isHydrated = useAuthStore((s) => s.isHydrated);
  const isGuest = useAuthStore((s) => s.isGuest);
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);

  useEffect(() => { tripIdRef.current = tripId; }, [tripId]);
  useEffect(() => { currentUserIdRef.current = currentUserId; }, [currentUserId]);

  const connect = useCallback(() => {
    const currentTripId = tripIdRef.current;
    if (!currentTripId) return;
    const token = getAccessToken();
    if (!token) {
      console.info("[WS] No token — running in local-only mode");
      return;
    }

    if (ws.current && ws.current.readyState !== WebSocket.CLOSED) {
      ws.current.close(1000, "Reconnecting");
    }

    const url = `${getWsUrl()}?token=${encodeURIComponent(token)}&tripId=${encodeURIComponent(currentTripId)}`;
    const socket = new WebSocket(url);
    ws.current = socket;

    socket.onopen = () => {
      setConnected(true);
      console.log("[WS] Connected to trip", currentTripId);
    };

    socket.onmessage = (event) => {
      try {
        const msg = JSON.parse(event.data);
        const uid = currentUserIdRef.current;
        const tid = tripIdRef.current;
        const store = useTripsStore.getState();

        switch (msg.type) {
          case "online_users":
            setOnlineUsers(msg.users);
            break;
          case "user_online":
            setOnlineUsers((prev) => {
              if (prev.find((u) => u.userId === msg.userId)) return prev;
              return [...prev, { userId: msg.userId, userName: msg.userName }];
            });
            break;
          case "user_offline":
            setOnlineUsers((prev) => prev.filter((u) => u.userId !== msg.userId));
            setTypingUsers((prev) => prev.filter((u) => u.userId !== msg.userId));
            break;
          case "typing":
            if (msg.userId !== uid) {
              setTypingUsers((prev) => {
                if (prev.find((u) => u.userId === msg.userId)) return prev;
                return [...prev, { userId: msg.userId, userName: msg.userName }];
              });
            }
            break;
          case "stop_typing":
            setTypingUsers((prev) => prev.filter((u) => u.userId !== msg.userId));
            break;
          case "new_message":
            if (tid && msg.message) {
              store.addGroupMessage(tid, {
                id: msg.message.id,
                userId: msg.message.user_id,
                text: msg.message.text,
                timestamp: msg.message.created_at,
                type: msg.message.type ?? "user",
                replyTo: msg.message.reply_to,
                reactions: msg.message.reactions ?? [],
                poll: msg.message.poll ?? undefined,
                userName: msg.message.user_name,
                userAvatar: msg.message.user_avatar,
                attachments: msg.message.attachments ?? undefined,
              });
            }
            break;
          case "message_deleted":
            if (tid && msg.messageId) {
              store.removeGroupMessage(tid, msg.messageId);
            }
            break;
          case "message_updated":
            if (tid && msg.message) {
              store.updateGroupMessage(tid, msg.message.id, {
                text: msg.message.text,
                editedAt: msg.message.edited_at ?? undefined,
              });
            }
            break;
          case "reaction_updated":
            if (tid && msg.messageId) {
              store.updateGroupMessage(tid, msg.messageId, { reactions: msg.reactions ?? [] });
            }
            break;
          case "poll_voted":
            if (tid && msg.messageId && msg.poll) {
              store.updateGroupMessage(tid, msg.messageId, { poll: msg.poll });
            }
            break;
          case "location_update":
            if (tid && msg.userId && typeof msg.lat === "number" && typeof msg.lng === "number") {
              store.setLiveLocation(tid, {
                userId: msg.userId,
                userName: msg.userName ?? "",
                lat: msg.lat,
                lng: msg.lng,
                at: msg.at ?? Date.now(),
              });
            }
            break;
          case "location_off":
            if (tid && msg.userId) {
              store.removeLiveLocation(tid, msg.userId);
            }
            break;
          case "locations_snapshot":
            if (tid && Array.isArray(msg.locations)) {
              store.setLiveLocations(tid, msg.locations);
            }
            break;
          case "task_created":
            if (tid && msg.task) store.addTask(tid, mapTaskRow(msg.task));
            break;
          case "task_updated":
            if (tid && msg.task) store.updateTask(tid, msg.task.id, mapTaskRow(msg.task));
            break;
          case "task_deleted":
            if (tid && msg.taskId) store.removeTask(tid, msg.taskId);
            break;
          case "member_joined":
          case "member_removed":
          case "route_updated":
            // Sync the latest trip data from server so all clients see updated
            // member roster and shared route/memberSelections without page reload.
            if (tid) {
              store.syncTrip(tid).catch((err) =>
                console.error("[WS] syncTrip after member/route event:", err)
              );
            }
            break;
          case "pong":
            break;
        }
      } catch (err) {
        console.error("[WS] Parse error:", err);
      }
    };

    socket.onclose = (event) => {
      setConnected(false);
      ws.current = null;
      if (event.code !== 1000 && event.code !== 4001 && event.code !== 4003) {
        reconnectTimer.current = setTimeout(connect, 3000);
      }
    };

    socket.onerror = () => {
      socket.close();
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!isHydrated || !tripId || isGuest || !isAuthenticated) return;

    let cancelled = false;
    let retryTimer: ReturnType<typeof setTimeout> | null = null;

    const startChat = (attempt = 0) => {
      if (cancelled) return;
      const token = getAccessToken();
      if (!token) {
        if (attempt < 30) {
          retryTimer = setTimeout(() => startChat(attempt + 1), 300);
        }
        return;
      }
      void useTripsStore.getState().fetchGroupMessages(tripId);
      void useTripsStore.getState().fetchTasks(tripId);
      connect();
    };

    startChat();

    const pingInterval = setInterval(() => {
      if (ws.current?.readyState === WebSocket.OPEN) {
        ws.current.send(JSON.stringify({ type: "ping" }));
      }
    }, 30000);

    return () => {
      cancelled = true;
      if (retryTimer) clearTimeout(retryTimer);
      clearInterval(pingInterval);
      if (reconnectTimer.current) clearTimeout(reconnectTimer.current);
      ws.current?.close(1000, "Component unmounted");
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tripId, isHydrated, isGuest, isAuthenticated]);

  const sendTyping = useCallback(() => {
    if (ws.current?.readyState === WebSocket.OPEN) {
      ws.current.send(JSON.stringify({ type: "typing", tripId: tripIdRef.current }));
    }
  }, []);

  const sendStopTyping = useCallback(() => {
    if (ws.current?.readyState === WebSocket.OPEN) {
      ws.current.send(JSON.stringify({ type: "stop_typing", tripId: tripIdRef.current }));
    }
  }, []);

  const sendMessage = useCallback(
    async (text: string, replyTo?: string) => {
      const tid = tripIdRef.current;
      if (!tid) return null;
      try {
        const msg = await api.post<any>(`/trips/${tid}/messages`, { text, replyTo });
        useTripsStore.getState().addGroupMessage(tid, {
          id: msg.id,
          userId: msg.user_id,
          text: msg.text,
          timestamp: msg.created_at,
          type: "user",
          replyTo: msg.reply_to,
          reactions: [],
        });
        sendStopTyping();
        return msg;
      } catch (err) {
        console.error("[chat] sendMessage error:", err);
        throw err;
      }
    },
    [sendStopTyping]
  );

  const addReaction = useCallback(async (messageId: string, emoji: string) => {
    const tid = tripIdRef.current;
    if (!tid) return;
    try {
      await api.patch<any>(`/trips/${tid}/messages/${messageId}/reactions`, { emoji });
      // Оптимистичное обновление не нужно — сервер сам broadcast через WS
    } catch (err) {
      console.error("[chat] addReaction error:", err);
      throw err;
    }
  }, []);

  const createPoll = useCallback(async (question: string, options: string[]) => {
    const tid = tripIdRef.current;
    if (!tid) return null;
    try {
      const msg = await api.post<any>(`/trips/${tid}/polls`, { question, options });
      useTripsStore.getState().addGroupMessage(tid, {
        id: msg.id,
        userId: msg.user_id,
        text: msg.text,
        timestamp: msg.created_at,
        type: "poll",
        reactions: [],
        poll: msg.poll,
        userName: msg.userName,
        userAvatar: msg.userAvatar,
      });
      return msg;
    } catch (err) {
      console.error("[chat] createPoll error:", err);
      throw err;
    }
  }, []);

  const votePoll = useCallback(async (messageId: string, optionId: string) => {
    const tid = tripIdRef.current;
    if (!tid) return;
    try {
      const result = await api.post<{ poll: any }>(`/trips/${tid}/polls/${messageId}/vote`, { optionId });
      useTripsStore.getState().updateGroupMessage(tid, messageId, { poll: result.poll });
    } catch (err) {
      console.error("[chat] votePoll error:", err);
      throw err;
    }
  }, []);

  const sendLocationShare = useCallback((lat: number, lng: number) => {
    if (ws.current?.readyState === WebSocket.OPEN) {
      ws.current.send(JSON.stringify({ type: "location_share", lat, lng }));
    }
  }, []);

  const sendLocationOff = useCallback(() => {
    if (ws.current?.readyState === WebSocket.OPEN) {
      ws.current.send(JSON.stringify({ type: "location_off" }));
    }
  }, []);

  const deleteMessage = useCallback(async (messageId: string) => {
    const tid = tripIdRef.current;
    if (!tid) return;
    try {
      await api.delete(`/trips/${tid}/messages/${messageId}`);
      useTripsStore.getState().removeGroupMessage(tid, messageId);
    } catch (err) {
      console.error("[chat] deleteMessage error:", err);
      throw err;
    }
  }, []);

  const editMessage = useCallback(async (messageId: string, text: string) => {
    const tid = tripIdRef.current;
    if (!tid) return;
    try {
      const updated = await api.patch<{
        id: string;
        text: string;
        edited_at?: string;
      }>(`/trips/${tid}/messages/${messageId}`, { text });
      useTripsStore.getState().updateGroupMessage(tid, messageId, {
        text: updated.text,
        editedAt: updated.edited_at ?? new Date().toISOString(),
      });
    } catch (err) {
      console.error("[chat] editMessage error:", err);
      throw err;
    }
  }, []);

  const loadMoreMessages = useCallback(async () => {
    const tid = tripIdRef.current;
    if (!tid) return false;
    return useTripsStore.getState().loadMoreGroupMessages(tid);
  }, []);

  const markAsRead = useCallback(async (lastReadMessageId: string) => {
    const tid = tripIdRef.current;
    if (!tid) return;
    await useTripsStore.getState().markChatRead(tid, lastReadMessageId);
  }, []);

  return {
    connected,
    onlineUsers,
    typingUsers,
    sendMessage,
    sendTyping,
    sendStopTyping,
    addReaction,
    createPoll,
    votePoll,
    sendLocationShare,
    sendLocationOff,
    deleteMessage,
    editMessage,
    loadMoreMessages,
    markAsRead,
  };
}
