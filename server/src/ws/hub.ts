import type { WebSocket } from "ws";

export interface WsClient {
  ws: WebSocket;
  userId: string;
  userName: string;
  tripId: string;
}

interface Room {
  clients: Set<WsClient>;
  locations: Map<string, { userId: string; userName: string; lat: number; lng: number; at: number }>;
}

class Hub {
  private rooms = new Map<string, Room>();

  join(client: WsClient) {
    let room = this.rooms.get(client.tripId);
    if (!room) {
      room = { clients: new Set(), locations: new Map() };
      this.rooms.set(client.tripId, room);
    }
    room.clients.add(client);
    // Snapshot of who is online
    const users = Array.from(
      new Map(Array.from(room.clients).map((c) => [c.userId, { userId: c.userId, userName: c.userName }])).values()
    );
    this.send(client.ws, { type: "online_users", users });
    if (room.locations.size > 0) {
      this.send(client.ws, {
        type: "locations_snapshot",
        locations: Array.from(room.locations.values()),
      });
    }
    this.broadcast(
      client.tripId,
      { type: "user_online", userId: client.userId, userName: client.userName },
      { exceptUser: client.userId }
    );
  }

  leave(client: WsClient) {
    const room = this.rooms.get(client.tripId);
    if (!room) return;
    room.clients.delete(client);
    const stillHere = Array.from(room.clients).some((c) => c.userId === client.userId);
    if (!stillHere) {
      room.locations.delete(client.userId);
      this.broadcast(client.tripId, { type: "user_offline", userId: client.userId });
    }
    if (room.clients.size === 0) this.rooms.delete(client.tripId);
  }

  setLocation(client: WsClient, lat: number, lng: number) {
    const room = this.rooms.get(client.tripId);
    if (!room) return;
    const loc = { userId: client.userId, userName: client.userName, lat, lng, at: Date.now() };
    room.locations.set(client.userId, loc);
    this.broadcast(client.tripId, { type: "location_update", ...loc });
  }

  clearLocation(client: WsClient) {
    const room = this.rooms.get(client.tripId);
    if (!room) return;
    room.locations.delete(client.userId);
    this.broadcast(client.tripId, { type: "location_off", userId: client.userId });
  }

  broadcast(tripId: string, payload: unknown, opts: { exceptUser?: string } = {}) {
    const room = this.rooms.get(tripId);
    if (!room) return;
    const data = JSON.stringify(payload);
    for (const client of room.clients) {
      if (opts.exceptUser && client.userId === opts.exceptUser) continue;
      try {
        client.ws.send(data);
      } catch {
        /* socket may be closing */
      }
    }
  }

  sendToUsers(tripId: string, userIds: Iterable<string>, payload: unknown) {
    const room = this.rooms.get(tripId);
    if (!room) return;
    const recipients = new Set(userIds);
    const data = JSON.stringify(payload);
    for (const client of room.clients) {
      if (!recipients.has(client.userId)) continue;
      try {
        client.ws.send(data);
      } catch {
        /* socket may be closing */
      }
    }
  }

  disconnectUser(tripId: string, userId: string, reason = "Trip access revoked") {
    const room = this.rooms.get(tripId);
    if (!room) return;
    for (const client of Array.from(room.clients)) {
      if (client.userId !== userId) continue;
      this.send(client.ws, { type: "access_revoked", tripId, reason });
      try {
        client.ws.close(4003, reason.slice(0, 120));
      } catch {
        this.leave(client);
      }
    }
  }

  private send(ws: WebSocket, payload: unknown) {
    try {
      ws.send(JSON.stringify(payload));
    } catch {
      /* ignore */
    }
  }
}

export const hub = new Hub();
