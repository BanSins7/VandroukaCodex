-- Repair legacy production DB where earlier migrations were marked applied
-- but CREATE TABLE IF NOT EXISTS skipped tables due to uuid/text type mismatches.

ALTER TABLE trip_location_selections
  ADD COLUMN IF NOT EXISTS name TEXT,
  ADD COLUMN IF NOT EXISTS description TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS estimated_time TEXT,
  ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ NOT NULL DEFAULT now();

UPDATE trip_location_selections tls
SET name = lc.name,
    description = COALESCE(lc.description, '')
FROM location_catalog lc
WHERE lc.id = tls.catalog_location_id
  AND (tls.name IS NULL OR tls.name = '');

CREATE TABLE IF NOT EXISTS budget_expenses (
  id TEXT PRIMARY KEY,
  trip_id UUID NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
  category_id TEXT NOT NULL DEFAULT 'other',
  title TEXT NOT NULL,
  paid_by TEXT NOT NULL,
  amount NUMERIC(12, 2) NOT NULL,
  currency TEXT NOT NULL DEFAULT 'BYN',
  split_with TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS budget_expenses_trip_created_idx ON budget_expenses(trip_id, created_at DESC);

CREATE TABLE IF NOT EXISTS trip_bookings (
  id TEXT PRIMARY KEY,
  trip_id UUID NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
  type TEXT NOT NULL,
  category TEXT NOT NULL,
  title TEXT NOT NULL,
  description TEXT,
  amount NUMERIC(12, 2) NOT NULL DEFAULT 0,
  currency TEXT NOT NULL DEFAULT 'BYN',
  paid_by TEXT NOT NULL,
  split_with TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  status TEXT NOT NULL DEFAULT 'pending',
  details_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  transport_mode TEXT,
  offer_id TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS trip_bookings_trip_created_idx ON trip_bookings(trip_id, created_at DESC);

CREATE TABLE IF NOT EXISTS transport_offers_cache (
  id TEXT PRIMARY KEY,
  trip_id UUID REFERENCES trips(id) ON DELETE CASCADE,
  payload_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS transport_offers_cache_trip_expires_idx
  ON transport_offers_cache(trip_id, expires_at DESC);

CREATE TABLE IF NOT EXISTS friendships (
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  friend_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  note TEXT,
  shared_count INT NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, friend_id)
);
CREATE INDEX IF NOT EXISTS friendships_friend_idx ON friendships(friend_id);

CREATE TABLE IF NOT EXISTS message_reads (
  trip_id UUID NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  last_read_message_id TEXT,
  last_read_at TIMESTAMPTZ,
  PRIMARY KEY (trip_id, user_id)
);
