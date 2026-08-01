"use client";

import { useEffect } from "react";
import { getAccessToken, tryRefreshTokens } from "@/lib/apiClient";
import { getPublicWsUrl } from "@/lib/backendUrl";
import { useAuthStore } from "@/store/authStore";

export function useParticipantTransportRealtime(
  tripId: string | null,
  onUpdate: () => void
) {
  const isHydrated = useAuthStore((state) => state.isHydrated);
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated);
  const isGuest = useAuthStore((state) => state.isGuest);

  useEffect(() => {
    if (!tripId || !isHydrated || !isAuthenticated || isGuest) return;
    let cancelled = false;
    let socket: WebSocket | null = null;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let attempts = 0;

    const scheduleReconnect = () => {
      if (cancelled || reconnectTimer || attempts >= 5) return;
      const delay = Math.min(12_000, 1_500 * 2 ** attempts);
      attempts += 1;
      reconnectTimer = setTimeout(() => {
        reconnectTimer = null;
        void connect();
      }, delay);
    };

    const connect = async () => {
      if (cancelled) return;
      if (!getAccessToken()) await tryRefreshTokens();
      const token = getAccessToken();
      if (!token || cancelled) return;
      socket = new WebSocket(
        `${getPublicWsUrl()}?token=${encodeURIComponent(token)}&tripId=${encodeURIComponent(tripId)}`
      );
      socket.onopen = () => { attempts = 0; };
      socket.onmessage = (event) => {
        try {
          const message = JSON.parse(event.data) as { type?: string };
          if (message.type === "participant_transport_updated") onUpdate();
        } catch {
          // Ignore unrelated malformed frames; normal API refetch remains available.
        }
      };
      socket.onclose = (event) => {
        socket = null;
        if (event.code !== 1000 && event.code !== 4001 && event.code !== 4003) scheduleReconnect();
      };
      socket.onerror = () => socket?.close();
    };

    void connect();
    return () => {
      cancelled = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      socket?.close(1000, "Participant transport listener closed");
    };
  }, [isAuthenticated, isGuest, isHydrated, onUpdate, tripId]);
}
