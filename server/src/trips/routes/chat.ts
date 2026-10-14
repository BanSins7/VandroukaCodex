import { Router, type Response } from "express";
import rateLimit from "express-rate-limit";
import { z } from "zod";
import { query, queryOne, withTransaction } from "../../db.js";
import type { MessageRow } from "../../db/types.js";
import { uuid } from "../../lib/ids.js";
import type { AuthedRequest } from "../../auth/middleware.js";
import { authorizeTrip, hasTripCapability, type TripAccess, type TripCapability } from "../access.js";
import { getUser, touchTrip } from "../onboarding.js";
import { messageToApi, safeJSON } from "../mapper.js";
import { hub } from "../../ws/hub.js";
import { AI_GUIDE_USER_ID, AI_GUIDE_USER_NAME } from "../../constants/aiGuide.js";
import { getEffectiveBillingAccess } from "../../billing/service.js";

export const chatRouter = Router({ mergeParams: true });

async function requireChatAccess(
  req: AuthedRequest,
  res: Response,
  capability: Extract<TripCapability, "chat:read" | "chat:write">
): Promise<TripAccess | null> {
  const result = await authorizeTrip(req.params.tripId!, req.user!.sub, capability);
  if (!result.ok) {
    res.status(result.status).json({ error: result.error, code: result.code });
    return null;
  }

  const billing = await getEffectiveBillingAccess(req.user!.sub, req.params.tripId!);
  if (billing.tier === "FREE") {
    res.status(402).json({
      error: "Group chat is available on a paid plan",
      code: "SUBSCRIPTION_REQUIRED",
      billingMode: billing.billingMode,
      organizerPaymentPending: billing.billingMode === "organizer" && !billing.groupCovered,
    });
    return null;
  }
  return result.access;
}

const messageRateLimit = rateLimit({
  windowMs: 60_000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => {
    const authed = req as AuthedRequest;
    return `${authed.user?.sub ?? "anon"}:${req.params.tripId ?? "unknown"}`;
  },
  message: { error: "Too many messages, slow down" },
});

const messageSchema = z.object({
  text: z.string().min(1).max(4000),
  replyTo: z.string().optional(),
});

chatRouter.get("/", async (req: AuthedRequest, res) => {
  const tripId = req.params.tripId!;
  const access = await requireChatAccess(req, res, "chat:read");
  if (!access) return;

  const limit = Math.min(Math.max(Number(req.query.limit) || 50, 1), 100);
  const cursor = typeof req.query.cursor === "string" ? req.query.cursor : null;
  let before: { created_at: string; id: string } | null = null;
  if (cursor) {
    try {
      const decoded = JSON.parse(Buffer.from(cursor, "base64url").toString("utf8")) as { t?: unknown; id?: unknown };
      if (typeof decoded.t !== "string" || Number.isNaN(Date.parse(decoded.t)) || typeof decoded.id !== "string" || !decoded.id) {
        return res.status(400).json({ error: "Invalid message cursor" });
      }
      before = { created_at: decoded.t, id: decoded.id };
    } catch {
      return res.status(400).json({ error: "Invalid message cursor" });
    }
  }

  let rows: MessageRow[];
  if (before) {
    rows = await query<MessageRow>(
      `SELECT * FROM messages
       WHERE trip_id = $1 AND is_deleted = false
         AND (created_at, id) < ($2::timestamptz, $3::text)
       ORDER BY created_at DESC, id DESC LIMIT $4`,
      [tripId, before.created_at, before.id, limit + 1]
    );
  } else {
    rows = await query<MessageRow>(
      `SELECT * FROM messages
       WHERE trip_id = $1 AND is_deleted = false
       ORDER BY created_at DESC, id DESC LIMIT $2`,
      [tripId, limit + 1]
    );
  }

  const hasMore = rows.length > limit;
  const page = (hasMore ? rows.slice(0, limit) : rows).reverse().map(messageToApi);
  const oldest = page[0];
  const nextCursor = hasMore && oldest
    ? Buffer.from(JSON.stringify({ t: oldest.created_at, id: oldest.id })).toString("base64url")
    : null;
  res.json({ items: page, next_cursor: nextCursor });
});

chatRouter.post("/", messageRateLimit, async (req: AuthedRequest, res) => {
  const tripId = req.params.tripId!;
  const access = await requireChatAccess(req, res, "chat:write");
  if (!access) return;

  const parsed = messageSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Invalid payload" });

  const user = await getUser(req.user!.sub);
  if (!user) return res.status(401).json({ error: "User missing" });

  if (parsed.data.replyTo) {
    const reply = await queryOne<{ id: string }>(
      "SELECT id FROM messages WHERE id = $1 AND trip_id = $2 AND is_deleted = false",
      [parsed.data.replyTo, tripId]
    );
    if (!reply) return res.status(400).json({ error: "Reply target not found" });
  }

  const id = uuid();
  await query(
    `INSERT INTO messages (id, trip_id, user_id, user_name, user_avatar, text, type, author_role, reply_to, reactions_json, attachments_json, created_at)
     VALUES ($1, $2, $3, $4, $5, $6, 'user', $7, $8, '[]', '[]', now())`,
    [id, tripId, user.id, user.name, user.avatar, parsed.data.text, access.role, parsed.data.replyTo ?? null]
  );

  const row = await queryOne<MessageRow>("SELECT * FROM messages WHERE id = $1", [id]);
  if (!row) return res.status(500).json({ error: "Failed to save message" });
  const payload = messageToApi(row);
  await touchTrip(tripId);
  hub.broadcast(tripId, { type: "new_message", message: payload }, { exceptUser: user.id });
  res.json(payload);
});

chatRouter.get("/read", async (req: AuthedRequest, res) => {
  const tripId = req.params.tripId!;
  const access = await requireChatAccess(req, res, "chat:read");
  if (!access) return;

  const row = await queryOne<{ last_read_message_id: string | null; last_read_at: string | null }>(
    `SELECT last_read_message_id, last_read_at FROM message_reads
     WHERE trip_id = $1 AND user_id = $2`,
    [tripId, req.user!.sub]
  );
  res.json({
    last_read_message_id: row?.last_read_message_id ?? null,
    last_read_at: row?.last_read_at ?? null,
  });
});

chatRouter.post("/read", async (req: AuthedRequest, res) => {
  const tripId = req.params.tripId!;
  const access = await requireChatAccess(req, res, "chat:read");
  if (!access) return;

  const lastReadId = z.string().optional().parse(req.body?.last_read_message_id);
  let resolvedLastReadId: string | null = lastReadId ?? null;
  if (resolvedLastReadId) {
    const exists = await queryOne<{ id: string }>(
      "SELECT id FROM messages WHERE id = $1 AND trip_id = $2",
      [resolvedLastReadId, tripId]
    );
    if (!exists) resolvedLastReadId = null;
  }
  await query(
    `INSERT INTO message_reads (trip_id, user_id, last_read_message_id, last_read_at)
     VALUES ($1, $2, $3, now())
     ON CONFLICT (trip_id, user_id)
     DO UPDATE SET last_read_message_id = EXCLUDED.last_read_message_id, last_read_at = now()
     WHERE EXCLUDED.last_read_message_id IS NOT NULL
       AND (
         message_reads.last_read_message_id IS NULL
         OR (SELECT (created_at, id) FROM messages WHERE id = EXCLUDED.last_read_message_id)
            > (SELECT (created_at, id) FROM messages WHERE id = message_reads.last_read_message_id)
       )`,
    [tripId, req.user!.sub, resolvedLastReadId]
  );
  res.status(204).end();
});

const editMessageSchema = z.object({
  text: z.string().min(1).max(4000),
});

chatRouter.patch("/:messageId", async (req: AuthedRequest, res) => {
  const tripId = req.params.tripId!;
  const access = await requireChatAccess(req, res, "chat:write");
  if (!access) return;

  const parsed = editMessageSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Invalid payload" });

  const row = await queryOne<MessageRow>(
    "SELECT * FROM messages WHERE id = $1 AND trip_id = $2 AND is_deleted = false AND type = 'user'",
    [req.params.messageId, tripId]
  );
  if (!row) return res.status(404).json({ error: "Message not found" });
  if (row.user_id !== req.user!.sub) {
    return res.status(403).json({ error: "Cannot edit this message" });
  }

  await query(
    "UPDATE messages SET text = $1, edited_at = now() WHERE id = $2",
    [parsed.data.text, row.id]
  );

  const updated = await queryOne<MessageRow>("SELECT * FROM messages WHERE id = $1", [row.id]);
  if (!updated) return res.status(500).json({ error: "Failed to update message" });
  const payload = messageToApi(updated);
  hub.broadcast(tripId, { type: "message_updated", message: payload });
  res.json(payload);
});

/** Client-authored AI messages are forbidden. The Next AI server persists replies
 * via the service-authenticated /api/internal/trips/:tripId/messages/ai path. */
chatRouter.post("/ai-reply", (_req: AuthedRequest, res) => {
  return res.status(403).json({ error: "AI replies must originate from the trusted AI service", code: "AI_REPLY_FORBIDDEN" });
});

chatRouter.patch("/:messageId/reactions", async (req: AuthedRequest, res) => {
  const tripId = req.params.tripId!;
  const access = await requireChatAccess(req, res, "chat:write");
  if (!access) return;

  const emoji = z.string().min(1).max(16).safeParse(req.body?.emoji);
  if (!emoji.success) return res.status(400).json({ error: "Invalid payload" });

  const result = await withTransaction(async (client) => {
    const locked = await client.query<MessageRow>(
      "SELECT * FROM messages WHERE id = $1 AND trip_id = $2 AND is_deleted = false FOR UPDATE",
      [req.params.messageId, tripId]
    );
    const row = locked.rows[0];
    if (!row) return null;

    const reactions = safeJSON<Array<{ emoji: string; userIds: string[] }>>(row.reactions_json, []);
    const userId = req.user!.sub;
    const existing = reactions.find((r) => r.emoji === emoji.data);
    if (existing) {
      existing.userIds = existing.userIds.includes(userId)
        ? existing.userIds.filter((u) => u !== userId)
        : [...existing.userIds, userId];
    } else {
      reactions.push({ emoji: emoji.data, userIds: [userId] });
    }
    const cleaned = reactions.filter((r) => r.userIds.length > 0);

    await client.query("UPDATE messages SET reactions_json = $1::jsonb WHERE id = $2", [
      JSON.stringify(cleaned),
      row.id,
    ]);
    return { messageId: row.id, reactions: cleaned };
  });

  if (!result) return res.status(404).json({ error: "Message not found" });
  hub.broadcast(tripId, { type: "reaction_updated", messageId: result.messageId, reactions: result.reactions });
  res.json({ reactions: result.reactions });
});

chatRouter.delete("/:messageId", async (req: AuthedRequest, res) => {
  const tripId = req.params.tripId!;
  const access = await requireChatAccess(req, res, "chat:write");
  if (!access) return;

  const row = await queryOne<MessageRow>(
    "SELECT * FROM messages WHERE id = $1 AND trip_id = $2 AND is_deleted = false",
    [req.params.messageId, tripId]
  );
  if (!row) return res.status(404).json({ error: "Message not found" });

  if (row.user_id !== req.user!.sub && !hasTripCapability(access, "chat:moderate")) {
    return res.status(403).json({ error: "Cannot delete this message" });
  }

  await query(
    "UPDATE messages SET is_deleted = true, deleted_by = $1 WHERE id = $2",
    [req.user!.sub, row.id]
  );
  hub.broadcast(tripId, { type: "message_deleted", messageId: row.id });
  res.status(204).end();
});

export function validateAttachments(raw: unknown): unknown[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .slice(0, 10)
    .filter((item) => item && typeof item === "object" && typeof (item as { type?: unknown }).type === "string");
}

export async function insertAiMessage(
  tripId: string,
  text: string,
  attachments: unknown[] = []
): Promise<ReturnType<typeof messageToApi>> {
  const aiUserId = AI_GUIDE_USER_ID;
  const aiUserName = AI_GUIDE_USER_NAME;
  const id = uuid();
  const safeAttachments = validateAttachments(attachments);

  await query(
    `INSERT INTO messages (id, trip_id, user_id, user_name, text, type, author_role, reactions_json, attachments_json, created_at)
     VALUES ($1, $2, $3, $4, $5, 'ai', 'ai', '[]', $6::jsonb, now())`,
    [id, tripId, aiUserId, aiUserName, text, JSON.stringify(safeAttachments)]
  );

  const row = await queryOne<MessageRow>("SELECT * FROM messages WHERE id = $1", [id]);
  if (!row) throw new Error("Failed to insert AI message");
  const payload = messageToApi(row);
  await touchTrip(tripId);
  hub.broadcast(tripId, { type: "new_message", message: payload });
  return payload;
}
