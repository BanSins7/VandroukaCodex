import { Router } from "express";
import { z } from "zod";
import { requireAuth, type AuthedRequest } from "../auth/middleware.js";
import { query, queryOne } from "../db.js";

export const notificationsRouter = Router();
notificationsRouter.use(requireAuth);

const listQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(50),
});

function mapNotification(row: {
  id: string;
  type: string;
  title: string;
  message: string;
  action_url: string | null;
  read_at: string | null;
  created_at: string;
  trip_id: string | null;
  calendar_event_id: string | null;
  reminder_offset_minutes: number | null;
  event_at: string | null;
}) {
  return {
    id: row.id,
    type: row.type,
    title: row.title,
    message: row.message,
    actionUrl: row.action_url ?? undefined,
    read: Boolean(row.read_at),
    timestamp: row.created_at,
    tripId: row.trip_id ?? undefined,
    calendarEventId: row.calendar_event_id ?? undefined,
    reminderOffsetMinutes: row.reminder_offset_minutes ?? undefined,
    eventAt: row.event_at ?? undefined,
  };
}

notificationsRouter.get("/", async (req: AuthedRequest, res) => {
  const parsed = listQuerySchema.safeParse(req.query);
  if (!parsed.success) return res.status(400).json({ error: "Invalid query" });

  const rows = await query<{
    id: string;
    type: string;
    title: string;
    message: string;
    action_url: string | null;
    read_at: string | null;
    created_at: string;
    trip_id: string | null;
    calendar_event_id: string | null;
    reminder_offset_minutes: number | null;
    event_at: string | null;
  }>(
    `SELECT id, type, title, message, action_url, read_at, created_at,
            trip_id, calendar_event_id, reminder_offset_minutes, event_at
     FROM user_notifications
     WHERE user_id = $1
     ORDER BY created_at DESC
     LIMIT $2`,
    [req.user!.sub, parsed.data.limit],
  );

  res.json({ items: rows.map(mapNotification) });
});

notificationsRouter.get("/unread-count", async (req: AuthedRequest, res) => {
  const row = await queryOne<{ count: string }>(
    `SELECT count(*)::text AS count
     FROM user_notifications
     WHERE user_id = $1 AND read_at IS NULL`,
    [req.user!.sub],
  );
  res.json({ count: Number(row?.count ?? 0) });
});

notificationsRouter.patch("/:id/read", async (req: AuthedRequest, res) => {
  const row = await queryOne<{ id: string }>(
    `UPDATE user_notifications
     SET read_at = COALESCE(read_at, now())
     WHERE id = $1 AND user_id = $2
     RETURNING id`,
    [req.params.id, req.user!.sub],
  );
  if (!row) return res.status(404).json({ error: "Notification not found" });
  res.status(204).end();
});

notificationsRouter.post("/read-all", async (req: AuthedRequest, res) => {
  await query(
    `UPDATE user_notifications
     SET read_at = COALESCE(read_at, now())
     WHERE user_id = $1 AND read_at IS NULL`,
    [req.user!.sub],
  );
  res.status(204).end();
});

notificationsRouter.delete("/:id", async (req: AuthedRequest, res) => {
  const row = await queryOne<{ id: string }>(
    `DELETE FROM user_notifications
     WHERE id = $1 AND user_id = $2
     RETURNING id`,
    [req.params.id, req.user!.sub],
  );
  if (!row) return res.status(404).json({ error: "Notification not found" });
  res.status(204).end();
});
