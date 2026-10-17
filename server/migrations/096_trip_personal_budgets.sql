-- Additive per-person limits; no deletion or rewrite of existing shared data.
CREATE TABLE IF NOT EXISTS trip_personal_budgets (
  trip_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  total_limit NUMERIC(14, 2) NOT NULL DEFAULT 0 CHECK (total_limit >= 0),
  category_limits_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (trip_id, user_id)
);
