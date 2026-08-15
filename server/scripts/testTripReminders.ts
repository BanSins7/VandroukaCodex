import "../src/env.js";
import { query, queryOne } from "../src/db.js";
import { dispatchDueTripReminders, buildReminderCopy } from "../src/notifications/tripReminders.js";
import { uuid } from "../src/lib/ids.js";

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

async function main() {
  const userId = uuid();
  const tripId = uuid();
  const eventId = `reminder-test-${uuid()}`;
  const email = `trip-reminder-${Date.now()}@example.invalid`;
  const eventDate = "2026-08-16";
  const eventTime = "13:00"; // Europe/Minsk => 10:00Z

  const ru = buildReminderCopy({
    locale: "ru",
    offsetMinutes: 1440,
    eventTitle: "Тестовое событие",
    tripName: "Тестовая поездка",
    eventAt: new Date("2026-08-16T10:00:00.000Z"),
    timeZone: "Europe/Minsk",
  });
  assert(ru.message.includes("Через 24 часа"), "24h copy is incorrect");

  try {
    await query(
      `INSERT INTO users (id, email, password_hash, name, avatar, is_verified, profile_json, notifications_json, deleted_at)
       VALUES ($1, $2, 'test-only', 'Reminder Test', NULL, true, $3::jsonb, $4::jsonb, NULL)`,
      [
        userId,
        email,
        JSON.stringify({ language: "ru", timezone: "Europe/Minsk" }),
        JSON.stringify({ tripReminders: true, email: false }),
      ],
    );
    await query(
      `INSERT INTO trips (id, owner_id, name, description, note, total_budget, workspace_mode, settings_json, created_at, updated_at, group_status)
       VALUES ($1, $2, 'Reminder Test Trip', '', '', 0, 'solo', '{}'::jsonb, now(), now(), 'active')`,
      [tripId, userId],
    );
    await query(
      `INSERT INTO calendar_events (id, trip_id, date, start_time, type, title, lines_json, position)
       VALUES ($1, $2, $3, $4::time, 'activity', 'Reminder Test Event', $5::jsonb, 0)`,
      [eventId, tripId, eventDate, eventTime, JSON.stringify([{ key: "", fallback: `${eventTime} • test` }])],
    );

    const first24 = await dispatchDueTripReminders({
      now: new Date("2026-08-15T10:00:00.000Z"),
      sendEmails: false,
      graceMinutes: 2,
      timeZone: "Europe/Minsk",
    });
    assert(first24.created === 1, `expected one 24h reminder, got ${first24.created}`);

    const duplicate24 = await dispatchDueTripReminders({
      now: new Date("2026-08-15T10:00:30.000Z"),
      sendEmails: false,
      graceMinutes: 2,
      timeZone: "Europe/Minsk",
    });
    assert(duplicate24.created === 0, "24h reminder was duplicated");

    const first1 = await dispatchDueTripReminders({
      now: new Date("2026-08-16T09:00:00.000Z"),
      sendEmails: false,
      graceMinutes: 2,
      timeZone: "Europe/Minsk",
    });
    assert(first1.created === 1, `expected one 1h reminder, got ${first1.created}`);

    const count = await queryOne<{ count: string }>(
      `SELECT count(*)::text AS count
       FROM user_notifications
       WHERE user_id = $1 AND calendar_event_id = $2`,
      [userId, eventId],
    );
    assert(Number(count?.count ?? 0) === 2, "expected exactly two persisted reminders");

    const offsets = await query<{ reminder_offset_minutes: number }>(
      `SELECT reminder_offset_minutes
       FROM user_notifications
       WHERE user_id = $1 AND calendar_event_id = $2
       ORDER BY reminder_offset_minutes DESC`,
      [userId, eventId],
    );
    assert(offsets.map((row) => row.reminder_offset_minutes).join(",") === "1440,60", "wrong reminder offsets persisted");

    await query(
      `UPDATE users
       SET notifications_json = notifications_json || '{"tripReminders": false}'::jsonb
       WHERE id = $1`,
      [userId],
    );
    await query(
      `UPDATE calendar_events SET date = '2026-08-17', start_time = '13:00'::time WHERE id = $1`,
      [eventId],
    );
    const disabled = await dispatchDueTripReminders({
      now: new Date("2026-08-16T10:00:00.000Z"),
      sendEmails: false,
      graceMinutes: 2,
      timeZone: "Europe/Minsk",
    });
    assert(disabled.created === 0, "tripReminders=false was ignored");

    console.log("PASS 24-hour reminder created once");
    console.log("PASS 1-hour reminder created once");
    console.log("PASS duplicate scheduler runs are idempotent");
    console.log("PASS reminders persist in user_notifications");
    console.log("PASS tripReminders=false suppresses delivery");
    console.log("5/5 trip reminder integration checks passed");
  } finally {
    await query("DELETE FROM user_notifications WHERE user_id = $1", [userId]).catch(() => undefined);
    await query("DELETE FROM calendar_events WHERE id = $1", [eventId]).catch(() => undefined);
    await query("DELETE FROM trips WHERE id = $1", [tripId]).catch(() => undefined);
    await query("DELETE FROM users WHERE id = $1", [userId]).catch(() => undefined);
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
