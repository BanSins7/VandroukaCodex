-- Production DB predates full schema; CREATE TABLE IF NOT EXISTS skipped column adds.
-- Align trip_members + workspace tables with current server code.

ALTER TABLE trip_members ADD COLUMN IF NOT EXISTS status TEXT;
ALTER TABLE trip_members ADD COLUMN IF NOT EXISTS preferences_json JSONB NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE trip_members ADD COLUMN IF NOT EXISTS location TEXT;

CREATE TABLE IF NOT EXISTS messages (
  id TEXT PRIMARY KEY,
  trip_id UUID NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  user_name TEXT NOT NULL,
  user_avatar TEXT,
  text TEXT NOT NULL DEFAULT '',
  type TEXT NOT NULL DEFAULT 'user',
  reply_to TEXT,
  reactions_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  poll_json JSONB,
  attachments_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  edited_at TIMESTAMPTZ,
  is_deleted BOOLEAN NOT NULL DEFAULT false,
  deleted_by TEXT
);
CREATE INDEX IF NOT EXISTS messages_trip_created_idx ON messages(trip_id, created_at DESC);

CREATE TABLE IF NOT EXISTS budget_categories (
  trip_id UUID NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
  id TEXT NOT NULL,
  limit_amount NUMERIC(12,2) NOT NULL DEFAULT 0,
  spent_amount NUMERIC(12,2) NOT NULL DEFAULT 0,
  PRIMARY KEY (trip_id, id)
);
