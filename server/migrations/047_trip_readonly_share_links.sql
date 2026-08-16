-- Read-only public sharing for trip routes.
-- Tokens are never stored in plaintext; only SHA-256 hashes are persisted.
-- Compatible with both historical TEXT and UUID trip/user identifiers.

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
    'CREATE TABLE IF NOT EXISTS trip_readonly_share_links (
       id TEXT PRIMARY KEY,
       trip_id %s NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
       token_hash TEXT NOT NULL UNIQUE,
       created_by %s REFERENCES users(id) ON DELETE SET NULL,
       expires_at TIMESTAMPTZ NOT NULL,
       revoked_at TIMESTAMPTZ,
       last_accessed_at TIMESTAMPTZ,
       created_at TIMESTAMPTZ NOT NULL DEFAULT now()
     )',
    trip_id_type,
    user_id_type
  );
END $$;

CREATE INDEX IF NOT EXISTS trip_readonly_share_links_trip_047_idx
  ON trip_readonly_share_links (trip_id, created_at DESC);

CREATE INDEX IF NOT EXISTS trip_readonly_share_links_active_047_idx
  ON trip_readonly_share_links (token_hash, expires_at)
  WHERE revoked_at IS NULL;
