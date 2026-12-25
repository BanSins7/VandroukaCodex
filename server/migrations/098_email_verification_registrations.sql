-- A repeated registration keeps its password and name with the e-mail code it
-- issued. They reach the account only when that mailbox is confirmed.
ALTER TABLE email_verification_challenges
  ADD COLUMN IF NOT EXISTS pending_password_hash TEXT,
  ADD COLUMN IF NOT EXISTS pending_name TEXT;

-- Wrong six-digit codes are counted per account, whatever address they come from.
ALTER TABLE users
  ADD COLUMN IF NOT EXISTS email_code_failures INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS email_code_failures_since TIMESTAMPTZ;
