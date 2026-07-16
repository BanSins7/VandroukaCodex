ALTER TABLE trips
  ADD COLUMN IF NOT EXISTS note TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS currency TEXT NOT NULL DEFAULT 'USD',
  ADD COLUMN IF NOT EXISTS workspace_mode TEXT NOT NULL DEFAULT 'solo',
  ADD COLUMN IF NOT EXISTS settings_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS route_json JSONB,
  ADD COLUMN IF NOT EXISTS creation_state_json JSONB;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE table_schema = current_schema()
      AND table_name = 'trips'
      AND column_name = 'route'
  ) THEN
    EXECUTE 'UPDATE trips
             SET route_json = COALESCE(route_json, route)
             WHERE route_json IS NULL AND route IS NOT NULL';
  END IF;
END $$;

ALTER TABLE trip_members
  ADD COLUMN IF NOT EXISTS preferences_json JSONB,
  ADD COLUMN IF NOT EXISTS status TEXT,
  ADD COLUMN IF NOT EXISTS location TEXT;

ALTER TABLE trip_invites
  ADD COLUMN IF NOT EXISTS token TEXT;

ALTER TABLE trip_invites
  ALTER COLUMN token SET DEFAULT uuid_generate_v4()::text;

CREATE UNIQUE INDEX IF NOT EXISTS trip_invites_token_unique_idx
  ON trip_invites(token)
  WHERE token IS NOT NULL;

CREATE TABLE IF NOT EXISTS friendships (
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  friend_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  note TEXT,
  shared_count INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, friend_id)
);

CREATE INDEX IF NOT EXISTS friendships_friend_idx ON friendships(friend_id);

CREATE TABLE IF NOT EXISTS friend_invites (
  token TEXT PRIMARY KEY,
  inviter_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  inviter_email TEXT NOT NULL,
  inviter_name TEXT NOT NULL,
  inviter_avatar TEXT,
  status TEXT NOT NULL DEFAULT 'pending',
  accepted_by UUID REFERENCES users(id) ON DELETE SET NULL,
  accepted_at TIMESTAMPTZ,
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS friend_invites_inviter_idx ON friend_invites(inviter_id);
