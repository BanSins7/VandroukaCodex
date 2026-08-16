import type { WebSocket, RawData } from "ws";
import type { WsClient } from "./hub.js";
import { hub } from "./hub.js";
import { AI_GUIDE_USER_ID, AI_GUIDE_USER_NAME } from "../constants/aiGuide.js";
import { isTripMember } from "../trips/access.js";
import { getEffectiveBillingAccess } from "../billing/service.js";

export function attachHandlers(ws: WebSocket, client: WsClient) {
  hub.join(client);

  const accessTimer = setInterval(() => {
    void isTripMember(client.tripId, client.userId).then((allowed) => {
      if (!allowed) hub.disconnectUser(client.tripId, client.userId, "Trip access revoked");
    }).catch(() => undefined);
  }, 5_000);
  accessTimer.unref();

  // Entitlements can expire while a long-lived chat socket is open. Check them
  // at a much lower cadence than membership to avoid turning WS presence into a
  // billing-query hot loop.
  const billingTimer = setInterval(() => {
    void getEffectiveBillingAccess(client.userId, client.tripId).then((access) => {
      if (access.tier === "FREE") hub.disconnectUser(client.tripId, client.userId, "Paid group access required");
    }).catch(() => hub.disconnectUser(client.tripId, client.userId, "Billing access unavailable"));
  }, 60_000);
  billingTimer.unref();

  ws.on("message", async (raw: RawData) => {
    if (!(await isTripMember(client.tripId, client.userId).catch(() => false))) {
      hub.disconnectUser(client.tripId, client.userId, "Trip access revoked");
      return;
    }
    let msg: any;
    try {
      msg = JSON.parse(raw.toString());
    } catch {
      return;
    }
    switch (msg?.type) {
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
      case "location_share":
        if (typeof msg.lat === "number" && typeof msg.lng === "number") {
          hub.setLocation(client, msg.lat, msg.lng);
        }
        break;
      case "location_off":
        hub.clearLocation(client);
        break;
    }
  });

  const cleanup = () => {
    clearInterval(accessTimer);
    clearInterval(billingTimer);
    hub.leave(client);
  };
  ws.on("close", cleanup);
  ws.on("error", cleanup);
}
