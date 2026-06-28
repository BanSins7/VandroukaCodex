import type { WebSocket, RawData } from "ws";
import type { WsClient } from "./hub.js";
import { hub } from "./hub.js";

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
            userId: process.env.INTERNAL_AI_USER_ID ?? "ai-guide",
            userName: process.env.INTERNAL_AI_USER_NAME ?? "Алеся",
          },
          { exceptUser: client.userId }
        );
        break;
      case "ai_stop_typing":
        hub.broadcast(
          client.tripId,
          {
            type: "ai_stop_typing",
            userId: process.env.INTERNAL_AI_USER_ID ?? "ai-guide",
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
