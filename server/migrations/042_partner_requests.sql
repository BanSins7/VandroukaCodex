CREATE TABLE IF NOT EXISTS partner_requests (
  id TEXT PRIMARY KEY,
  request_type TEXT NOT NULL CHECK (request_type IN ('catalog', 'event')),
  object_name TEXT,
  object_category TEXT,
  address TEXT,
  event_name TEXT,
  event_datetime TEXT,
  venue TEXT,
  event_category TEXT,
  participation_cost TEXT,
  contact_name TEXT NOT NULL,
  phone TEXT,
  email TEXT NOT NULL,
  description TEXT NOT NULL,
  official_url TEXT,
  photo_url TEXT,
  status TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'processing', 'approved', 'rejected', 'closed')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS partner_requests_status_created_idx
  ON partner_requests (status, created_at DESC);

CREATE INDEX IF NOT EXISTS partner_requests_type_created_idx
  ON partner_requests (request_type, created_at DESC);
