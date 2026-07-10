CREATE TABLE IF NOT EXISTS escort_requests (
  id TEXT PRIMARY KEY,
  subtype TEXT NOT NULL CHECK (subtype IN ('flight', 'hotel', 'transfer')),
  trip_id TEXT REFERENCES trips(id) ON DELETE SET NULL,
  contact_json JSONB NOT NULL,
  form_fields_json JSONB NOT NULL DEFAULT '{}',
  comment TEXT,
  status TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'processing', 'done', 'closed')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE users ADD COLUMN IF NOT EXISTS email_verification_token TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS email_verification_expires TIMESTAMPTZ;
