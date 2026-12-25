import type { Server } from "node:http";
import type { Duplex } from "node:stream";
import { WebSocketServer } from "ws";
import { verifyAccess } from "../auth/jwt.js";
import { isTripMember } from "../trips/access.js";
import { attachHandlers } from "./handlers.js";

function refuse(socket: Duplex, status: string, headers: string[] = []): void {
  if (socket.destroyed) return;
  socket.write([`HTTP/1.1 ${status}`, "Connection: close", ...headers, "", ""].join("\r\n"));
  socket.destroy();
}

function parseUpgradeUrl(rawUrl: string | undefined): URL | null {
  try {
    // The Host header is untrusted and not needed: only the path and query matter.
    return new URL(rawUrl ?? "/", "http://localhost");
  } catch {
    return null;
  }
}

/** Trip chat WebSocket: only an authenticated member of the trip may connect. */
export function attachWebSocketServer(server: Server): WebSocketServer {
  const wss = new WebSocketServer({ noServer: true, maxPayload: 64 * 1024 });

  server.on("upgrade", async (request, socket, head) => {
    // A client that resets the connection during authorization must not raise
    // an unhandled "error" event.
    socket.on("error", () => socket.destroy());

    try {
      const url = parseUpgradeUrl(request.url);
      if (!url) return refuse(socket, "400 Bad Request");
      if (url.pathname !== "/ws") {
        socket.destroy();
        return;
      }
      const token = url.searchParams.get("token");
      const tripId = url.searchParams.get("tripId");
      if (!token || !tripId || tripId.includes("\0")) return refuse(socket, "400 Bad Request");

      const payload = verifyAccess(token);
      if (!payload) return refuse(socket, "401 Unauthorized");
      if (!(await isTripMember(tripId, payload.sub))) return refuse(socket, "403 Forbidden");
      if (socket.destroyed) return;

      wss.handleUpgrade(request, socket, head, (ws) => {
        attachHandlers(ws, { ws, userId: payload.sub, userName: payload.name, tripId });
      });
    } catch (err) {
      console.warn("[ws] upgrade authorization failed:", err instanceof Error ? err.message : err);
      refuse(socket, "503 Service Unavailable", ["Retry-After: 5"]);
    }
  });

  return wss;
}
