import { WebSocketServer, WebSocket } from "ws";
import { IncomingMessage } from "http";
import { Server } from "http";
import { verifyAccessToken } from "../lib/jwt";
import { queryOne } from "../db/pool";

interface WsClient {
  ws: WebSocket;
  userId: string;
  userName: string;
  tripId: string;
}

type WsMessage =
  | { type: "typing"; tripId: string }
  | { type: "stop_typing"; tripId: string }
  | { type: "ping" }
  | { type: "location_share"; lat: number; lng: number }
  | { type: "location_off" };

const clients = new Map<string, WsClient>(); // key = userId:tripId

// Live-локации участников: tripId → userId → {lat,lng,at,name}
interface LiveLocation {
  userId: string;
  userName: string;
  lat: number;
  lng: number;
  at: number;
}
const liveLocations = new Map<string, Map<string, LiveLocation>>();

function broadcast(tripId: string, data: object, excludeUserId?: string) {
  const payload = JSON.stringify(data);
  for (const client of clients.values()) {
    if (client.tripId === tripId && client.userId !== excludeUserId) {
      if (client.ws.readyState === WebSocket.OPEN) {
        client.ws.send(payload);
      }
    }
  }
}

export function setupWebSocket(server: Server) {
  const wss = new WebSocketServer({ server, path: "/ws" });

  wss.on("connection", async (ws: WebSocket, req: IncomingMessage) => {
    // Аутентификация через query param: /ws?token=...&tripId=...
    const url = new URL(req.url ?? "", "http://localhost");
    const token = url.searchParams.get("token");
    const tripId = url.searchParams.get("tripId");

    if (!token || !tripId) {
      ws.close(4001, "token and tripId required");
      return;
    }

    let userId: string;
    try {
      const payload = verifyAccessToken(token);
      userId = payload.sub;
    } catch {
      ws.close(4001, "Invalid token");
      return;
    }

    // Проверяем доступ к поездке
    const access = await queryOne(
      `SELECT 1 FROM trips t
       LEFT JOIN trip_members tm ON tm.trip_id = t.id AND tm.user_id = $2
       WHERE t.id = $1 AND (t.owner_id = $2 OR tm.user_id IS NOT NULL)`,
      [tripId, userId]
    );
    if (!access) {
      ws.close(4003, "No access to trip");
      return;
    }

    const user = await queryOne<{ name: string }>(
      "SELECT name FROM users WHERE id = $1",
      [userId]
    );

    const clientKey = `${userId}:${tripId}`;
    const client: WsClient = {
      ws,
      userId,
      userName: user?.name ?? "Unknown",
      tripId,
    };
    clients.set(clientKey, client);

    // Уведомляем остальных о подключении
    broadcast(tripId, { type: "user_online", userId, userName: client.userName }, userId);

    ws.on("message", (raw) => {
      let msg: WsMessage;
      try {
        msg = JSON.parse(raw.toString());
      } catch {
        return;
      }

      switch (msg.type) {
        case "typing":
          broadcast(tripId, {
            type: "typing",
            userId,
            userName: client.userName,
          }, userId);
          break;

        case "stop_typing":
          broadcast(tripId, {
            type: "stop_typing",
            userId,
          }, userId);
          break;

        case "ping":
          ws.send(JSON.stringify({ type: "pong" }));
          break;

        case "location_share": {
          // basic sanity check
          const { lat, lng } = msg;
          if (typeof lat !== "number" || typeof lng !== "number") break;
          if (Math.abs(lat) > 90 || Math.abs(lng) > 180) break;

          let perTrip = liveLocations.get(tripId);
          if (!perTrip) {
            perTrip = new Map();
            liveLocations.set(tripId, perTrip);
          }
          const loc: LiveLocation = {
            userId,
            userName: client.userName,
            lat,
            lng,
            at: Date.now(),
          };
          perTrip.set(userId, loc);
          broadcast(tripId, { type: "location_update", ...loc }, userId);
          break;
        }

        case "location_off": {
          const perTrip = liveLocations.get(tripId);
          if (perTrip?.has(userId)) {
            perTrip.delete(userId);
            broadcast(tripId, { type: "location_off", userId });
          }
          break;
        }
      }
    });

    ws.on("close", () => {
      clients.delete(clientKey);
      // Снимаем live-локацию пользователя
      const perTrip = liveLocations.get(tripId);
      if (perTrip?.has(userId)) {
        perTrip.delete(userId);
        broadcast(tripId, { type: "location_off", userId });
      }
      broadcast(tripId, { type: "user_offline", userId }, userId);
    });

    ws.on("error", (err) => {
      console.error(`[WS] Error for ${userId}:`, err.message);
      clients.delete(clientKey);
    });

    // Отправляем список онлайн-пользователей новому клиенту
    // Exclude the connecting user themselves from the list (they know they're online)
    const online = Array.from(clients.values())
      .filter((c) => c.tripId === tripId && c.userId !== userId)
      .map((c) => ({ userId: c.userId, userName: c.userName }));

    ws.send(JSON.stringify({ type: "online_users", users: online }));

    // Снимок live-локаций для нового подключившегося
    const perTrip = liveLocations.get(tripId);
    if (perTrip && perTrip.size > 0) {
      const locations = Array.from(perTrip.values()).filter((l) => l.userId !== userId);
      if (locations.length > 0) {
        ws.send(JSON.stringify({ type: "locations_snapshot", locations }));
      }
    }
  });

  console.log("[WS] WebSocket server ready at /ws");
  return wss;
}

/** Отправить новое сообщение всем участникам поездки (вызывается из REST).
 *  senderUserId исключается из рассылки — сообщение уже добавлено на клиенте через REST. */
export function broadcastNewMessage(tripId: string, message: object, senderUserId?: string) {
  broadcast(tripId, { type: "new_message", message }, senderUserId);
}

/** Обновление реакций на сообщение — broadcast всем участникам */
export function broadcastReactionUpdate(
  tripId: string,
  messageId: string,
  reactions: Array<{ emoji: string; userIds: string[] }>
) {
  broadcast(tripId, { type: "reaction_updated", messageId, reactions });
}

/** Live-локация участника (вызывается из REST если нужно) */
export function broadcastLocationUpdate(
  tripId: string,
  userId: string,
  userName: string,
  lat: number,
  lng: number
) {
  broadcast(tripId, { type: "location_update", userId, userName, lat, lng, at: Date.now() });
}

/** Прекратить шарить локацию (вызывается из REST если нужно) */
export function broadcastLocationOff(tripId: string, userId: string) {
  const perTrip = liveLocations.get(tripId);
  perTrip?.delete(userId);
  broadcast(tripId, { type: "location_off", userId });
}

/** Голос в опросе — обновление вариантов */
export function broadcastPollVote(
  tripId: string,
  messageId: string,
  poll: { question: string; options: Array<{ id: string; text: string; voterIds: string[] }> }
) {
  broadcast(tripId, { type: "poll_voted", messageId, poll });
}

/** Создание / обновление task в чек-листе */
export function broadcastTaskUpdate(tripId: string, event: string, task: object) {
  broadcast(tripId, { type: event, task });
}

/** Удаление task из чек-листа */
export function broadcastTaskDelete(tripId: string, taskId: string) {
  broadcast(tripId, { type: "task_deleted", taskId });
}

/** Новый участник вступил — уведомляем всех в поездке чтобы обновили список участников */
export function broadcastMemberJoined(tripId: string, userId: string, userName: string) {
  broadcast(tripId, { type: "member_joined", userId, userName });
}

/** Участник удалён — уведомляем всех в поездке чтобы обновили список участников */
export function broadcastMemberRemoved(tripId: string, memberId: string) {
  broadcast(tripId, { type: "member_removed", memberId });
}

/** Маршрут поездки обновлён — уведомляем всех участников для обновления карты и планировщика */
export function broadcastRouteUpdated(tripId: string, senderUserId?: string) {
  broadcast(tripId, { type: "route_updated", tripId }, senderUserId);
}
