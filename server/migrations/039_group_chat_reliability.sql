-- Package 23: idempotent group chat, stable cursors and membership mentions.

ALTER TABLE messages
  ADD COLUMN IF NOT EXISTS client_message_key TEXT,
  ADD COLUMN IF NOT EXISTS mentions_json JSONB NOT NULL DEFAULT '[]'::jsonb;

CREATE UNIQUE INDEX IF NOT EXISTS messages_sender_client_key_039_uidx
  ON messages(trip_id, user_id, client_message_key);

CREATE INDEX IF NOT EXISTS messages_trip_stable_cursor_039_idx
  ON messages(trip_id, created_at DESC, id DESC)
  WHERE is_deleted = false;

DO $$
DECLARE
  message_id_type TEXT;
  trip_id_type TEXT;
  user_id_type TEXT;
  membership_id_type TEXT;
BEGIN
  SELECT pg_catalog.format_type(a.atttypid, a.atttypmod)
    INTO message_id_type
  FROM pg_catalog.pg_attribute a
  WHERE a.attrelid = 'messages'::regclass AND a.attname = 'id' AND NOT a.attisdropped;

  SELECT pg_catalog.format_type(a.atttypid, a.atttypmod)
    INTO trip_id_type
  FROM pg_catalog.pg_attribute a
  WHERE a.attrelid = 'trips'::regclass AND a.attname = 'id' AND NOT a.attisdropped;

  SELECT pg_catalog.format_type(a.atttypid, a.atttypmod)
    INTO user_id_type
  FROM pg_catalog.pg_attribute a
  WHERE a.attrelid = 'users'::regclass AND a.attname = 'id' AND NOT a.attisdropped;

  SELECT pg_catalog.format_type(a.atttypid, a.atttypmod)
    INTO membership_id_type
  FROM pg_catalog.pg_attribute a
  WHERE a.attrelid = 'trip_members'::regclass AND a.attname = 'membership_id' AND NOT a.attisdropped;

  EXECUTE format(
    'CREATE TABLE IF NOT EXISTS message_mentions (
       message_id %s NOT NULL REFERENCES messages(id) ON DELETE CASCADE,
       trip_id %s NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
       membership_id %s REFERENCES trip_members(membership_id) ON DELETE SET NULL,
       recipient_user_id %s NOT NULL REFERENCES users(id) ON DELETE CASCADE,
       created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
       delivered_at TIMESTAMPTZ,
       read_at TIMESTAMPTZ,
       PRIMARY KEY (message_id, recipient_user_id)
     )',
    message_id_type,
    trip_id_type,
    membership_id_type,
    user_id_type
  );
END $$;

CREATE INDEX IF NOT EXISTS message_mentions_recipient_039_idx
  ON message_mentions(recipient_user_id, created_at DESC);
