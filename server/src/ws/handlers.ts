import type { WebSocket, RawData } from "ws";
import type { WsClient } from "./hub.js";
import { hub } from "./hub.js";
import { AI_GUIDE_USER_ID, AI_GUIDE_USER_NAME } from "../constants/aiGuide.js";
import { isTripMember } from "../trips/access.js";

function positiveInterval(name: string, fallback: number): number {
  const parsed = Number(process.env[name] ?? fallback);
  return Number.isFinite(parsed) && parsed >= 5_000 ? Math.round(parsed) : fallback;
}

const MEMBERSHIP_RECHECK_MS = positiveInterval("WS_MEMBERSHIP_RECHECK_MS", 30_000);

export function attachHandlers(ws: WebSocket, client: WsClient) {
  hub.join(client);

  const accessTimer = setInterval(() => {
    void isTripMember(client.tripId, client.userId).then((allowed) => {
      if (!allowed) hub.disconnectUser(client.tripId, client.userId, "Trip access revoked");
    }).catch(() => undefined);
  }, MEMBERSHIP_RECHECK_MS);
  accessTimer.unref();

  const handleMessage = async (raw: RawData) => {
    if (!(await isTripMember(client.tripId, client.userId).catch(() => false))) {
      hub.disconnectUser(client.tripId, client.userId, "Trip access revoked");
      return;
    }

    let msg: unknown;
    try {
      msg = JSON.parse(raw.toString());
    } catch {
      return;
    }
    if (!msg || typeof msg !== "object") return;
    const body = msg as Record<string, unknown>;

    switch (body.type) {
      case "ping":
        try {
          ws.send(JSON.stringify({ type: "pong" }));
        } catch { /* noop */ }
        break;
      case "typing":
        hub.broadcast(
          client.tripId,
          { type: "typing", userId: client.userId, userName: client.userName },
          { exceptUser: client.userId }
        );
        break;
      case "stop_typing":
        hub.broadcast(
          client.tripId,
          { type: "stop_typing", userId: client.userId },
          { exceptUser: client.userId }
        );
        break;
      case "ai_typing":
        hub.broadcast(
          client.tripId,
          {
            type: "ai_typing",
            userId: AI_GUIDE_USER_ID,
            userName: AI_GUIDE_USER_NAME,
          },
          { exceptUser: client.userId }
        );
        break;
      case "ai_stop_typing":
        hub.broadcast(
          client.tripId,
          {
            type: "ai_stop_typing",
            userId: AI_GUIDE_USER_ID,
          },
          { exceptUser: client.userId }
        );
        break;
      case "location_share": {
        const lat = body.lat;
        const lng = body.lng;
        if (
          typeof lat === "number" && Number.isFinite(lat) && lat >= -90 && lat <= 90 &&
          typeof lng === "number" && Number.isFinite(lng) && lng >= -180 && lng <= 180
        ) {
          hub.setLocation(client, lat, lng);
        }
        break;
      }
      case "location_off":
        hub.clearLocation(client);
        break;
    }
  };

  ws.on("message", (raw: RawData) => {
    void handleMessage(raw).catch((err) => {
      console.warn("[ws] message handling failed:", err instanceof Error ? err.message : err);
    });
  });

  const cleanup = () => {
    clearInterval(accessTimer);
    hub.leave(client);
  };
  ws.on("close", cleanup);
  ws.on("error", cleanup);
}
