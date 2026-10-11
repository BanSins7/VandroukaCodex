import { Router } from "express";
import { z } from "zod";
import { requireAuth, type AuthedRequest } from "../auth/middleware.js";
import { query, queryOne } from "../db.js";
import { normalizePublicMessageLocale, type PublicMessageLocale } from "../lib/publicMessageCopy.js";
import { buildReminderCopy } from "./tripReminders.js";

/** Derived only from structured invitation records; never parse or translate user messages. */
function localizedInvitationCopy(kind: string, actor: string, tripName: string | null, locale: PublicMessageLocale) {
  if (kind === "friend-request") {
    return {
      ru: { title: "Новая заявка в друзья", message: `${actor} хочет добавить вас в друзья.` },
      be: { title: "Новая заяўка ў сябры", message: `${actor} хоча дадаць вас у сябры.` },
      en: { title: "New friend request", message: `${actor} wants to add you as a friend.` },
      zh: { title: "新的好友请求", message: `${actor} 想添加你为好友。` },
    }[locale];
  }
  if (kind === "friend-accepted") {
    return {
      ru: { title: "Заявка принята", message: `${actor} принял(а) вашу заявку в друзья.` },
      be: { title: "Заяўка прынята", message: `${actor} прыняў(ла) вашу заяўку ў сябры.` },
      en: { title: "Friend request accepted", message: `${actor} accepted your friend request.` },
      zh: { title: "好友请求已接受", message: `${actor} 已接受你的好友请求。` },
    }[locale];
  }
  if (kind === "trip-invite" && tripName) {
    return {
      ru: { title: "Приглашение в поездку", message: `${actor} приглашает вас в поездку «${tripName}».` },
      be: { title: "Запрашэнне ў паездку", message: `${actor} запрашае вас у паездку «${tripName}».` },
      en: { title: "Trip invitation", message: `${actor} invited you to “${tripName}”.` },
      zh: { title: "旅行邀请", message: `${actor} 邀请你参加“${tripName}”行程。` },
    }[locale];
  }
  return null;
}


export const notificationsRouter = Router();
notificationsRouter.use(requireAuth);

const listQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(50),
});

const notificationCenterStateSchema = z.object({
  readIds: z.array(z.string().min(1).max(300)).max(500).default([]),
  deletedIds: z.array(z.string().min(1).max(300)).max(500).default([]),
});

type NotificationCenterState = z.infer<typeof notificationCenterStateSchema>;

function normalizeCenterState(value: unknown): NotificationCenterState {
  const parsed = notificationCenterStateSchema.safeParse(value);
  if (!parsed.success) return { readIds: [], deletedIds: [] };
  return {
    readIds: [...new Set(parsed.data.readIds)].slice(-500),
    deletedIds: [...new Set(parsed.data.deletedIds)].slice(-500),
  };
}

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
  event_title: string | null;
  trip_name: string | null;
  invite_kind: string | null;
  invite_actor: string | null;
}, locale: PublicMessageLocale) {
  // Rebuild only structured system reminders, never user-written text.
  // Keep the original snapshot when the related event/trip was removed.
  const offset = row.reminder_offset_minutes;
  const eventDate = row.event_at ? new Date(row.event_at) : null;
  const canRelocalize = row.type === "reminder"
    && (offset === 1440 || offset === 60)
    && !!row.event_title && !!row.trip_name
    && !!eventDate && !Number.isNaN(eventDate.getTime());
  const invitation = row.type === "group" && row.invite_kind && row.invite_actor
    ? localizedInvitationCopy(row.invite_kind, row.invite_actor, row.trip_name, locale)
    : null;
  const localized = canRelocalize
    ? buildReminderCopy({
        locale, offsetMinutes: offset as 1440 | 60,
        eventTitle: row.event_title!, tripName: row.trip_name!, eventAt: eventDate!,
      })
    : invitation ?? { title: row.title, message: row.message };
  return {
    id: row.id,
    type: row.type,
    title: localized.title,
    message: localized.message,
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
    event_title: string | null;
    trip_name: string | null;
    invite_kind: string | null;
    invite_actor: string | null;
  }>(
    `SELECT n.id, n.type, n.title, n.message, n.action_url, n.read_at, n.created_at,
            n.trip_id, n.calendar_event_id, n.reminder_offset_minutes, n.event_at,
            ce.title AS event_title,
            COALESCE(tr.name, invite_trip.name) AS trip_name,
            CASE
              WHEN n.id LIKE 'friend-request-accepted:%' AND fi_accepted.token IS NOT NULL THEN 'friend-accepted'
              WHEN n.id LIKE 'friend-request:%' AND fi_request.token IS NOT NULL THEN 'friend-request'
              WHEN n.id LIKE 'trip-invite:%' AND tgi.id IS NOT NULL THEN 'trip-invite'
              ELSE NULL
            END AS invite_kind,
            COALESCE(friend_request_actor.name, friend_accepted_actor.name, trip_invite_actor.name) AS invite_actor
     FROM user_notifications n
     LEFT JOIN friend_invites fi_request
       ON n.id = 'friend-request:' || fi_request.token::text AND n.type = 'group'
     LEFT JOIN users friend_request_actor
       ON friend_request_actor.id = fi_request.inviter_id
     LEFT JOIN friend_invites fi_accepted
       ON n.id = 'friend-request-accepted:' || fi_accepted.token::text AND n.type = 'group'
     LEFT JOIN users friend_accepted_actor
       ON friend_accepted_actor.id = fi_accepted.invitee_id
     LEFT JOIN trip_group_invites tgi
       ON n.id = 'trip-invite:' || tgi.id::text
      AND tgi.trip_id::text = n.trip_id::text AND n.type = 'group'
     LEFT JOIN users trip_invite_actor
       ON trip_invite_actor.id = tgi.created_by
     LEFT JOIN trips invite_trip
       ON invite_trip.id = tgi.trip_id
     LEFT JOIN calendar_events ce
       ON ce.id::text = n.calendar_event_id::text
      AND ce.trip_id::text = n.trip_id::text
      AND n.type = 'reminder'
     LEFT JOIN trips tr ON tr.id::text = n.trip_id::text AND n.type = 'reminder'
     WHERE n.user_id = $1
     ORDER BY n.created_at DESC
     LIMIT $2`,
    [req.user!.sub, parsed.data.limit],
  );

  const locale = normalizePublicMessageLocale(req.get("accept-language"));
  res.json({ items: rows.map((row) => mapNotification(row, locale)) });
});

notificationsRouter.get("/state", async (req: AuthedRequest, res) => {
  const row = await queryOne<{ state: unknown }>(
    `SELECT notifications_json -> '_centerState' AS state
     FROM users
     WHERE id = $1`,
    [req.user!.sub],
  );
  if (!row) return res.status(404).json({ error: "User not found" });
  res.json(normalizeCenterState(row.state));
});

notificationsRouter.put("/state", async (req: AuthedRequest, res) => {
  const parsed = notificationCenterStateSchema.safeParse(req.body ?? {});
  if (!parsed.success) return res.status(400).json({ error: "Invalid notification state" });
  const state = normalizeCenterState(parsed.data);
  const row = await queryOne<{ id: string }>(
    `UPDATE users
     SET notifications_json = jsonb_set(
           COALESCE(notifications_json, '{}'::jsonb),
           '{_centerState}',
           $2::jsonb,
           true
         ),
         updated_at = now()
     WHERE id = $1
     RETURNING id`,
    [req.user!.sub, JSON.stringify(state)],
  );
  if (!row) return res.status(404).json({ error: "User not found" });
  res.json(state);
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
