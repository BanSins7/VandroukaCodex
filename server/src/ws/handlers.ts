import type { WebSocket, RawData } from "ws";
import type { WsClient } from "./hub.js";
import { hub } from "./hub.js";
import { AI_GUIDE_USER_ID, AI_GUIDE_USER_NAME } from "../constants/aiGuide.js";

export function attachHandlers(ws: WebSocket, client: WsClient) {
  hub.join(client);

  ws.on("message", (raw: RawData) => {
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

  ws.on("close", () => hub.leave(client));
  ws.on("error", () => hub.leave(client));
}
