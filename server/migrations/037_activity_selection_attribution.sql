-- Package 10: immutable activity attribution and optimistic collaboration.
-- The prompt's historical 032 reservation is occupied by package 09; this is
-- append-only and supports both TEXT and UUID production schemas.

ALTER TABLE trip_location_selections
  ADD COLUMN IF NOT EXISTS selection_id TEXT,
  ADD COLUMN IF NOT EXISTS added_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS added_by_kind TEXT,
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS source TEXT,
  ADD COLUMN IF NOT EXISTS status TEXT,
  ADD COLUMN IF NOT EXISTS day INTEGER,
  ADD COLUMN IF NOT EXISTS start_time TEXT,
  ADD COLUMN IF NOT EXISTS assigned_membership_ids TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  ADD COLUMN IF NOT EXISTS revision INTEGER;

DO $$
DECLARE
  user_id_type TEXT;
BEGIN
  SELECT pg_catalog.format_type(a.atttypid, a.atttypmod)
    INTO user_id_type
  FROM pg_catalog.pg_attribute a
  WHERE a.attrelid = 'users'::regclass
    AND a.attname = 'id'
    AND NOT a.attisdropped;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = current_schema()
      AND table_name = 'trip_location_selections'
      AND column_name = 'updated_by'
  ) THEN
    EXECUTE format(
      'ALTER TABLE trip_location_selections ADD COLUMN updated_by %s REFERENCES users(id) ON DELETE SET NULL',
      user_id_type
    );
  END IF;
END $$;

UPDATE trip_location_selections
SET selection_id = 'selection-' || md5(trip_id::text || ':' || catalog_location_id),
    added_at = COALESCE(added_at, created_at, now()),
    added_by_kind = COALESCE(added_by_kind, CASE WHEN added_by IS NULL THEN 'unknown' ELSE 'user' END),
    updated_at = COALESCE(updated_at, created_at, now()),
    source = COALESCE(source, 'import'),
    status = COALESCE(status, 'planned'),
    revision = COALESCE(revision, 1)
WHERE selection_id IS NULL
   OR added_at IS NULL
   OR added_by_kind IS NULL
   OR updated_at IS NULL
   OR source IS NULL
   OR status IS NULL
   OR revision IS NULL;

ALTER TABLE trip_location_selections
  ALTER COLUMN selection_id SET NOT NULL,
  ALTER COLUMN added_at SET NOT NULL,
  ALTER COLUMN added_at SET DEFAULT now(),
  ALTER COLUMN added_by_kind SET NOT NULL,
  ALTER COLUMN added_by_kind SET DEFAULT 'user',
  ALTER COLUMN updated_at SET NOT NULL,
  ALTER COLUMN updated_at SET DEFAULT now(),
  ALTER COLUMN source SET NOT NULL,
  ALTER COLUMN source SET DEFAULT 'manual',
  ALTER COLUMN status SET NOT NULL,
  ALTER COLUMN status SET DEFAULT 'planned',
  ALTER COLUMN revision SET NOT NULL,
  ALTER COLUMN revision SET DEFAULT 1;

ALTER TABLE trip_location_selections DROP CONSTRAINT IF EXISTS trip_location_selection_source_037_check;
ALTER TABLE trip_location_selections
  ADD CONSTRAINT trip_location_selection_source_037_check
  CHECK (source IN ('manual', 'onboarding', 'alesya', 'import')) NOT VALID;
ALTER TABLE trip_location_selections VALIDATE CONSTRAINT trip_location_selection_source_037_check;

ALTER TABLE trip_location_selections DROP CONSTRAINT IF EXISTS trip_location_selection_status_037_check;
ALTER TABLE trip_location_selections
  ADD CONSTRAINT trip_location_selection_status_037_check
  CHECK (status IN ('planned', 'confirmed', 'completed', 'cancelled')) NOT VALID;
ALTER TABLE trip_location_selections VALIDATE CONSTRAINT trip_location_selection_status_037_check;

ALTER TABLE trip_location_selections DROP CONSTRAINT IF EXISTS trip_location_selection_actor_kind_037_check;
ALTER TABLE trip_location_selections
  ADD CONSTRAINT trip_location_selection_actor_kind_037_check
  CHECK (added_by_kind IN ('user', 'system', 'unknown')) NOT VALID;
ALTER TABLE trip_location_selections VALIDATE CONSTRAINT trip_location_selection_actor_kind_037_check;

ALTER TABLE trip_location_selections DROP CONSTRAINT IF EXISTS trip_location_selection_revision_037_check;
ALTER TABLE trip_location_selections
  ADD CONSTRAINT trip_location_selection_revision_037_check CHECK (revision >= 1) NOT VALID;
ALTER TABLE trip_location_selections VALIDATE CONSTRAINT trip_location_selection_revision_037_check;

CREATE UNIQUE INDEX IF NOT EXISTS trip_location_selection_id_037_uidx
  ON trip_location_selections(selection_id);
CREATE INDEX IF NOT EXISTS trip_location_selection_trip_position_037_idx
  ON trip_location_selections(trip_id, position, selection_id);

CREATE OR REPLACE FUNCTION ensure_trip_location_selection_metadata_037()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.selection_id IS NULL OR btrim(NEW.selection_id) = '' THEN
    NEW.selection_id := 'selection-' || md5(
      NEW.trip_id::text || ':' || NEW.catalog_location_id || ':' || clock_timestamp()::text || ':' || random()::text
    );
  END IF;
  NEW.added_at := COALESCE(NEW.added_at, NEW.created_at, now());
  NEW.added_by_kind := COALESCE(NEW.added_by_kind, CASE WHEN NEW.added_by IS NULL THEN 'unknown' ELSE 'user' END);
  NEW.updated_at := COALESCE(NEW.updated_at, NEW.added_at, now());
  NEW.source := COALESCE(NEW.source, 'manual');
  NEW.status := COALESCE(NEW.status, 'planned');
  NEW.revision := COALESCE(NEW.revision, 1);
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trip_location_selection_metadata_037_trigger ON trip_location_selections;
CREATE TRIGGER trip_location_selection_metadata_037_trigger
BEFORE INSERT ON trip_location_selections
FOR EACH ROW
EXECUTE FUNCTION ensure_trip_location_selection_metadata_037();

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
    'CREATE TABLE IF NOT EXISTS trip_location_selection_audit (
       id BIGSERIAL PRIMARY KEY,
       trip_id %s NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
       selection_id TEXT NOT NULL,
       catalog_location_id TEXT NOT NULL,
       actor_user_id %s REFERENCES users(id) ON DELETE SET NULL,
       actor_kind TEXT NOT NULL CHECK (actor_kind IN (''user'', ''system'', ''unknown'')),
       event_type TEXT NOT NULL CHECK (event_type IN (''add'', ''update'', ''reorder'', ''remove'')),
       revision INTEGER NOT NULL,
       snapshot_json JSONB NOT NULL DEFAULT ''{}''::jsonb,
       created_at TIMESTAMPTZ NOT NULL DEFAULT now()
     )',
    trip_id_type,
    user_id_type
  );
END $$;

CREATE INDEX IF NOT EXISTS trip_location_selection_audit_trip_037_idx
  ON trip_location_selection_audit(trip_id, created_at DESC, id DESC);
