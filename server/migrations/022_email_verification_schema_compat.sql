ALTER TABLE users
  ADD COLUMN IF NOT EXISTS email_verification_token TEXT,
  ADD COLUMN IF NOT EXISTS email_verification_code_hash TEXT,
  ADD COLUMN IF NOT EXISTS email_verification_expires TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS email_verification_sent_at TIMESTAMPTZ;

DO $$
DECLARE
  user_id_type TEXT;
BEGIN
  SELECT format_type(attribute.atttypid, attribute.atttypmod)
    INTO user_id_type
  FROM pg_attribute attribute
  WHERE attribute.attrelid = 'users'::regclass
    AND attribute.attname = 'id'
    AND NOT attribute.attisdropped;

  EXECUTE format(
    'CREATE TABLE IF NOT EXISTS email_verification_challenges (
      id UUID PRIMARY KEY,
      user_id %s NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      token TEXT NOT NULL UNIQUE,
      code_hash TEXT NOT NULL,
      expires_at TIMESTAMPTZ NOT NULL,
      consumed_at TIMESTAMPTZ,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    )',
    user_id_type
  );
END $$;

CREATE INDEX IF NOT EXISTS idx_email_verification_challenges_user_active
  ON email_verification_challenges(user_id, expires_at DESC)
  WHERE consumed_at IS NULL;
