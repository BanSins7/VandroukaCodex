-- Persist scheduled calendar times and per-user trip reminders.
-- IDs are stored as text here because production/local baselines may use
-- UUID or TEXT identifiers; application joins cast safely when needed.

ALTER TABLE calendar_events
  ADD COLUMN IF NOT EXISTS start_time TIME;

-- Backfill route/manual events whose first rendered line starts with HH:mm.
UPDATE calendar_events
SET start_time = substring(lines_json #>> '{0,fallback}' from '((?:[01]?[0-9]|2[0-3]):[0-5][0-9])')::time
WHERE start_time IS NULL
  AND (lines_json #>> '{0,fallback}') ~ '((?:[01]?[0-9]|2[0-3]):[0-5][0-9])';

CREATE TABLE IF NOT EXISTS user_notifications (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  trip_id TEXT,
  calendar_event_id TEXT,
  event_at TIMESTAMPTZ,
  reminder_offset_minutes INTEGER,
  type TEXT NOT NULL DEFAULT 'reminder',
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  action_url TEXT,
  read_at TIMESTAMPTZ,
  email_sent_at TIMESTAMPTZ,
  email_error TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT user_notifications_reminder_offset_check
    CHECK (reminder_offset_minutes IS NULL OR reminder_offset_minutes IN (60, 1440))
);

CREATE UNIQUE INDEX IF NOT EXISTS user_notifications_reminder_unique_idx
  ON user_notifications (user_id, calendar_event_id, reminder_offset_minutes, event_at)
  WHERE calendar_event_id IS NOT NULL
    AND reminder_offset_minutes IS NOT NULL
    AND event_at IS NOT NULL;

CREATE INDEX IF NOT EXISTS user_notifications_user_created_idx
  ON user_notifications (user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS user_notifications_user_unread_idx
  ON user_notifications (user_id, created_at DESC)
  WHERE read_at IS NULL;
