import { query, queryOne } from "../db.js";
import { uuid } from "../lib/ids.js";
import { sendMail } from "../lib/email.js";

const DEFAULT_TIMEZONE = "Europe/Minsk";
const POLL_INTERVAL_MS = 60_000;
const DELIVERY_GRACE_MINUTES = 15;
const REMINDER_OFFSETS = [1440, 60] as const;

export type ReminderOffsetMinutes = (typeof REMINDER_OFFSETS)[number];

type ReminderLocale = "ru" | "en" | "be" | "zh";

type DueReminderRow = {
  event_id: string;
  trip_id: string;
  event_title: string;
  trip_name: string;
  event_at: Date | string;
  offset_minutes: ReminderOffsetMinutes;
  user_id: string;
  user_name: string;
  user_email: string;
  profile_json: unknown;
  notifications_json: unknown;
};

type NotificationInsertRow = { id: string };

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {};
}

function reminderLocale(profileJson: unknown): ReminderLocale {
  const raw = String(asRecord(profileJson).language ?? "ru").toLowerCase();
  if (raw.startsWith("en")) return "en";
  if (raw.startsWith("be")) return "be";
  if (raw.startsWith("zh")) return "zh";
  return "ru";
}

function reminderEnabled(notificationsJson: unknown): boolean {
  return asRecord(notificationsJson).tripReminders !== false;
}

function emailEnabled(notificationsJson: unknown): boolean {
  return asRecord(notificationsJson).email !== false;
}

function formatEventDate(eventAt: Date, locale: ReminderLocale, timeZone: string): string {
  const localeName = locale === "be" ? "be-BY" : locale === "zh" ? "zh-CN" : locale === "en" ? "en-GB" : "ru-RU";
  return new Intl.DateTimeFormat(localeName, {
    timeZone,
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  }).format(eventAt);
}

export function buildReminderCopy(input: {
  locale: ReminderLocale;
  offsetMinutes: ReminderOffsetMinutes;
  eventTitle: string;
  tripName: string;
  eventAt: Date;
  timeZone?: string;
}) {
  const { locale, offsetMinutes, eventTitle, tripName, eventAt } = input;
  const timeZone = input.timeZone ?? DEFAULT_TIMEZONE;
  const when = formatEventDate(eventAt, locale, timeZone);

  const byLocale: Record<ReminderLocale, { title: string; prefix24: string; prefix1: string; trip: string; open: string }> = {
    ru: {
      title: "Напоминание о поездке",
      prefix24: "Через 24 часа",
      prefix1: "Через 1 час",
      trip: "поездка",
      open: "Откройте календарь поездки, чтобы проверить план.",
    },
    en: {
      title: "Trip reminder",
      prefix24: "In 24 hours",
      prefix1: "In 1 hour",
      trip: "trip",
      open: "Open the trip calendar to review the plan.",
    },
    be: {
      title: "Напамін пра паездку",
      prefix24: "Праз 24 гадзіны",
      prefix1: "Праз 1 гадзіну",
      trip: "паездка",
      open: "Адкрыйце каляндар паездкі, каб праверыць план.",
    },
    zh: {
      title: "行程提醒",
      prefix24: "24 小时后",
      prefix1: "1 小时后",
      trip: "行程",
      open: "打开行程日历查看计划。",
    },
  };

  const copy = byLocale[locale];
  const prefix = offsetMinutes === 1440 ? copy.prefix24 : copy.prefix1;
  const message = locale === "zh"
    ? `${prefix}：${eventTitle}（${tripName}）。${when}。${copy.open}`
    : `${prefix}: «${eventTitle}» — ${copy.trip} «${tripName}». ${when}. ${copy.open}`;

  return { title: copy.title, message };
}

export async function dispatchDueTripReminders(options: {
  now?: Date;
  sendEmails?: boolean;
  graceMinutes?: number;
  timeZone?: string;
} = {}): Promise<{ created: number; emailsSent: number; emailFailures: number }> {
  const now = options.now ?? new Date();
  const sendEmails = options.sendEmails ?? true;
  const graceMinutes = Math.max(1, options.graceMinutes ?? DELIVERY_GRACE_MINUTES);
  const timeZone = options.timeZone ?? (process.env.TRIP_REMINDER_TIMEZONE?.trim() || DEFAULT_TIMEZONE);

  const rows = await query<DueReminderRow>(
    `WITH event_times AS (
       SELECT ce.id::text AS event_id,
              ce.trip_id::text AS trip_id,
              ce.title AS event_title,
              t.name AS trip_name,
              timezone($1, ce.date + ce.start_time) AS event_at
       FROM calendar_events ce
       JOIN trips t ON t.id::text = ce.trip_id::text
       WHERE ce.start_time IS NOT NULL
         AND COALESCE(t.group_status, 'active') = 'active'
     ), recipients AS (
       SELECT t.id::text AS trip_id, t.owner_id::text AS user_id
       FROM trips t
       UNION
       SELECT tm.trip_id::text AS trip_id, tm.user_id::text AS user_id
       FROM trip_members tm
     )
     SELECT et.event_id,
            et.trip_id,
            et.event_title,
            et.trip_name,
            et.event_at,
            offsets.offset_minutes,
            u.id::text AS user_id,
            u.name AS user_name,
            u.email AS user_email,
            u.profile_json,
            u.notifications_json
     FROM event_times et
     JOIN recipients r ON r.trip_id = et.trip_id
     JOIN users u ON u.id::text = r.user_id
     CROSS JOIN (VALUES (1440), (60)) AS offsets(offset_minutes)
     WHERE u.deleted_at IS NULL
       AND et.event_at > $2::timestamptz
       AND et.event_at - (offsets.offset_minutes * interval '1 minute') <= $2::timestamptz
       AND et.event_at - (offsets.offset_minutes * interval '1 minute') > $2::timestamptz - ($3::int * interval '1 minute')
     ORDER BY et.event_at ASC, offsets.offset_minutes DESC`,
    [timeZone, now.toISOString(), graceMinutes],
  );

  let created = 0;
  let emailsSent = 0;
  let emailFailures = 0;

  for (const row of rows) {
    if (!reminderEnabled(row.notifications_json)) continue;

    const eventAt = row.event_at instanceof Date ? row.event_at : new Date(row.event_at);
    if (Number.isNaN(eventAt.getTime())) continue;

    const copy = buildReminderCopy({
      locale: reminderLocale(row.profile_json),
      offsetMinutes: row.offset_minutes,
      eventTitle: row.event_title,
      tripName: row.trip_name,
      eventAt,
      timeZone,
    });
    const actionUrl = `/dashboard/trip/${row.trip_id}/calendar`;
    const notificationId = uuid();

    const inserted = await queryOne<NotificationInsertRow>(
      `INSERT INTO user_notifications (
         id, user_id, trip_id, calendar_event_id, event_at,
         reminder_offset_minutes, type, title, message, action_url, created_at
       )
       VALUES ($1, $2, $3, $4, $5, $6, 'reminder', $7, $8, $9, now())
       ON CONFLICT (user_id, calendar_event_id, reminder_offset_minutes, event_at)
       WHERE calendar_event_id IS NOT NULL
         AND reminder_offset_minutes IS NOT NULL
         AND event_at IS NOT NULL
       DO NOTHING
       RETURNING id`,
      [
        notificationId,
        row.user_id,
        row.trip_id,
        row.event_id,
        eventAt.toISOString(),
        row.offset_minutes,
        copy.title,
        copy.message,
        actionUrl,
      ],
    );

    if (!inserted) continue;
    created += 1;

    if (!sendEmails || !emailEnabled(row.notifications_json)) continue;

    const publicOrigin = (process.env.PUBLIC_APP_URL ?? "http://localhost:3000").replace(/\/$/, "");
    const localizedActionUrl = `/${reminderLocale(row.profile_json)}${actionUrl}`;
    const delivered = await sendMail({
      to: row.user_email,
      subject: copy.title,
      text: `${copy.message}\n\n${publicOrigin}${localizedActionUrl}`,
    });

    if (delivered) {
      emailsSent += 1;
      await query(
        "UPDATE user_notifications SET email_sent_at = now(), email_error = NULL WHERE id = $1",
        [inserted.id],
      );
    } else {
      emailFailures += 1;
      await query(
        "UPDATE user_notifications SET email_error = $2 WHERE id = $1",
        [inserted.id, "Email delivery failed"],
      );
    }
  }

  return { created, emailsSent, emailFailures };
}

export function startTripReminderScheduler(): () => void {
  if (process.env.TRIP_REMINDERS_ENABLED === "false") {
    console.log("[reminders] disabled via TRIP_REMINDERS_ENABLED=false");
    return () => undefined;
  }
  if (process.env.APP_ENV === "qa" && process.env.QA_DISABLE_EXTERNAL_STARTUP_TASKS === "true") {
    console.log("[reminders] disabled in isolated QA startup");
    return () => undefined;
  }

  let running = false;
  const run = async () => {
    if (running) return;
    running = true;
    try {
      const result = await dispatchDueTripReminders();
      if (result.created > 0 || result.emailFailures > 0) {
        console.log(`[reminders] created=${result.created} emails=${result.emailsSent} emailFailures=${result.emailFailures}`);
      }
    } catch (error) {
      console.warn("[reminders] dispatch failed:", error instanceof Error ? error.message : error);
    } finally {
      running = false;
    }
  };

  void run();
  const timer = setInterval(() => void run(), POLL_INTERVAL_MS);
  timer.unref();
  return () => clearInterval(timer);
}
