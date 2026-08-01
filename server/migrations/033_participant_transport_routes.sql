-- Prompt 11: participant-specific departure, return, transport and shared-map routes.
-- Append-only and compatible with both historical TEXT IDs and UUID production IDs.

ALTER TABLE trip_members ADD COLUMN IF NOT EXISTS membership_id TEXT;

UPDATE trip_members
SET membership_id = 'membership-' || md5(trip_id::text || ':' || user_id::text)
WHERE membership_id IS NULL OR btrim(membership_id) = '';

ALTER TABLE trip_members ALTER COLUMN membership_id SET NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS trip_members_membership_id_033_idx
  ON trip_members (membership_id);

DO $$
DECLARE
  trip_id_type TEXT;
  user_id_type TEXT;
BEGIN
  SELECT pg_catalog.format_type(a.atttypid, a.atttypmod)
    INTO trip_id_type
  FROM pg_catalog.pg_attribute a
  WHERE a.attrelid = 'trips'::regclass AND a.attname = 'id' AND NOT a.attisdropped;

  SELECT pg_catalog.format_type(a.atttypid, a.atttypmod)
    INTO user_id_type
  FROM pg_catalog.pg_attribute a
  WHERE a.attrelid = 'users'::regclass AND a.attname = 'id' AND NOT a.attisdropped;

  EXECUTE format(
    'CREATE TABLE IF NOT EXISTS participant_travel_plans (
       id TEXT PRIMARY KEY,
       trip_id %s NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
       membership_id TEXT NOT NULL REFERENCES trip_members(membership_id) ON DELETE CASCADE,
       user_id %s NOT NULL REFERENCES users(id) ON DELETE CASCADE,
       origin_json JSONB NOT NULL,
       destination_json JSONB NOT NULL,
       return_json JSONB NOT NULL,
       transit_json JSONB NOT NULL DEFAULT ''[]''::jsonb,
       outbound_at TIMESTAMPTZ NOT NULL,
       return_at TIMESTAMPTZ NOT NULL,
       mode TEXT NOT NULL CHECK (mode IN (''car'', ''bus'', ''train'', ''flight'', ''transit'', ''walking'')),
       provider_offer_json JSONB,
       provider_source TEXT,
       provider_fetched_at TIMESTAMPTZ,
       provider_expires_at TIMESTAMPTZ,
       estimated_duration_minutes INTEGER CHECK (estimated_duration_minutes IS NULL OR estimated_duration_minutes >= 0),
       estimated_distance_km NUMERIC(12, 3) CHECK (estimated_distance_km IS NULL OR estimated_distance_km >= 0),
       estimated_cost NUMERIC(12, 2) CHECK (estimated_cost IS NULL OR estimated_cost >= 0),
       currency TEXT NOT NULL DEFAULT ''BYN'' CHECK (currency IN (''BYN'', ''EUR'', ''USD'', ''RUB'')),
       color_key TEXT NOT NULL,
       status TEXT NOT NULL DEFAULT ''draft'' CHECK (status IN (''draft'', ''confirmed'', ''stale'', ''unavailable'')),
       revision INTEGER NOT NULL DEFAULT 1 CHECK (revision > 0),
       legs_json JSONB NOT NULL DEFAULT ''[]''::jsonb,
       created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
       updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
       UNIQUE (trip_id, membership_id),
       UNIQUE (trip_id, user_id),
       CHECK (return_at > outbound_at)
     )',
    trip_id_type,
    user_id_type
  );
END $$;

CREATE INDEX IF NOT EXISTS participant_travel_plans_trip_033_idx
  ON participant_travel_plans (trip_id, updated_at DESC);

CREATE INDEX IF NOT EXISTS participant_travel_plans_freshness_033_idx
  ON participant_travel_plans (provider_expires_at)
  WHERE provider_expires_at IS NOT NULL;
