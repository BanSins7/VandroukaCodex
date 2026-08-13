-- Repair schemas where migration 031 created trip_group_invites before
-- the nullable responder attribution column was added.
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
    SELECT 1
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'trip_group_invites'
      AND column_name = 'responded_by'
  ) THEN
    EXECUTE format(
      'ALTER TABLE trip_group_invites ADD COLUMN responded_by %s REFERENCES users(id) ON DELETE SET NULL',
      user_id_type
    );
  END IF;
END $$;
