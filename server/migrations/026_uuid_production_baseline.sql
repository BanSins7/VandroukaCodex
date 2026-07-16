-- Baseline the legacy UUID production database without replaying the original
-- TEXT-foreign-key migrations. All statements are append-only and idempotent.

CREATE TABLE IF NOT EXISTS tasks (
  id UUID PRIMARY KEY,
  trip_id UUID NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  assignee_id UUID,
  assignee_name TEXT,
  created_by UUID NOT NULL,
  completed BOOLEAN NOT NULL DEFAULT false,
  completed_at TIMESTAMPTZ,
  completed_by UUID,
  position INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS tasks_trip_idx ON tasks (trip_id, position, created_at);

DO $$
BEGIN
  IF to_regclass('public.trip_tasks') IS NOT NULL THEN
    INSERT INTO tasks (
      id, trip_id, title, description, assignee_id, assignee_name, created_by,
      completed, completed_at, completed_by, position, created_at, updated_at
    )
    SELECT tt.id, tt.trip_id, tt.title, COALESCE(tt.description, ''),
           tt.assignee_id, u.name, tt.created_by, COALESCE(tt.completed, false),
           tt.completed_at, tt.completed_by, COALESCE(tt.position, 0),
           COALESCE(tt.created_at, now()), COALESCE(tt.updated_at, now())
    FROM trip_tasks tt
    LEFT JOIN users u ON u.id = tt.assignee_id
    ON CONFLICT (id) DO NOTHING;
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS news_articles (
  id TEXT PRIMARY KEY,
  tag TEXT NOT NULL,
  title TEXT NOT NULL,
  summary TEXT NOT NULL,
  body_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  image TEXT NOT NULL,
  published_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  is_published BOOLEAN NOT NULL DEFAULT true,
  position INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS news_articles_published_idx
  ON news_articles (is_published, position DESC, published_at DESC);

CREATE TABLE IF NOT EXISTS escort_requests (
  id TEXT PRIMARY KEY,
  subtype TEXT NOT NULL CHECK (subtype IN ('flight', 'hotel', 'transfer')),
  trip_id UUID REFERENCES trips(id) ON DELETE SET NULL,
  contact_json JSONB NOT NULL,
  form_fields_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  comment TEXT,
  status TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'processing', 'done', 'closed')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS admin_audit_log (
  id BIGSERIAL PRIMARY KEY,
  admin_id TEXT NOT NULL,
  admin_email TEXT NOT NULL,
  admin_role TEXT NOT NULL,
  action TEXT NOT NULL,
  resource TEXT NOT NULL,
  resource_id TEXT NOT NULL,
  before_json JSONB,
  after_json JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS admin_audit_log_created_idx
  ON admin_audit_log (created_at DESC);
CREATE INDEX IF NOT EXISTS admin_audit_log_resource_idx
  ON admin_audit_log (resource, resource_id, created_at DESC);

CREATE OR REPLACE VIEW admin_trip_tasks AS
SELECT id, trip_id, title, assignee_name, completed, position, created_at, updated_at
FROM tasks;

COMMENT ON VIEW admin_trip_tasks IS
  'Read-only compatibility surface for Payload across legacy trip_tasks and current tasks schemas';

INSERT INTO users (id, email, name, password_hash, is_verified, created_at, updated_at)
VALUES (
  'a1e50000-0000-4000-8000-000000000001',
  'alesya@internal.vandrouka',
  'Алеся',
  '$2a$10$placeholder.hash.replaced.on.startup',
  true,
  now(),
  now()
)
ON CONFLICT (id) DO UPDATE SET
  name = EXCLUDED.name,
  is_verified = true,
  updated_at = now();

-- creation_state_json is the onboarding source of truth. Repair rows whose
-- compatibility-column default was installed after onboarding had completed.
UPDATE trips
SET currency = creation_state_json->>'budgetCurrency',
    updated_at = now()
WHERE creation_state_json->>'budgetCurrency' IN ('BYN', 'RUB', 'USD', 'EUR')
  AND currency IS DISTINCT FROM creation_state_json->>'budgetCurrency';
