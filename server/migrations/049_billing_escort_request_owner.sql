-- Tie paid Escort support requests to the authenticated subscriber who created them.
DO $$
DECLARE
  user_id_type TEXT;
BEGIN
  SELECT pg_catalog.format_type(a.atttypid, a.atttypmod)
    INTO user_id_type
  FROM pg_catalog.pg_attribute a
  WHERE a.attrelid = 'users'::regclass AND a.attname = 'id' AND NOT a.attisdropped;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_catalog.pg_attribute a
    WHERE a.attrelid = 'escort_requests'::regclass
      AND a.attname = 'requester_user_id'
      AND NOT a.attisdropped
  ) THEN
    EXECUTE format('ALTER TABLE escort_requests ADD COLUMN requester_user_id %s', user_id_type);
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'escort_requests_requester_user_049_fk'
  ) THEN
    ALTER TABLE escort_requests
      ADD CONSTRAINT escort_requests_requester_user_049_fk
      FOREIGN KEY (requester_user_id) REFERENCES users(id) ON DELETE SET NULL;
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS escort_requests_requester_created_049_idx
  ON escort_requests (requester_user_id, created_at DESC)
  WHERE requester_user_id IS NOT NULL;
