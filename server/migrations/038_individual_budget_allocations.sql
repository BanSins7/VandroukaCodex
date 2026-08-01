-- Package 12: canonical participant allocations and versioned budget ledger.

ALTER TABLE budget_expenses
  ADD COLUMN IF NOT EXISTS split_policy TEXT,
  ADD COLUMN IF NOT EXISTS normalized_amount_byn NUMERIC(14, 2),
  ADD COLUMN IF NOT EXISTS conversion_source TEXT,
  ADD COLUMN IF NOT EXISTS conversion_date DATE,
  ADD COLUMN IF NOT EXISTS source_kind TEXT,
  ADD COLUMN IF NOT EXISTS source_id TEXT,
  ADD COLUMN IF NOT EXISTS source_fetched_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS source_expires_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS revision INTEGER,
  ADD COLUMN IF NOT EXISTS settled BOOLEAN NOT NULL DEFAULT false;

DO $$
DECLARE
  user_id_type TEXT;
BEGIN
  SELECT pg_catalog.format_type(a.atttypid, a.atttypmod)
    INTO user_id_type
  FROM pg_catalog.pg_attribute a
  WHERE a.attrelid = 'users'::regclass AND a.attname = 'id' AND NOT a.attisdropped;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = current_schema() AND table_name = 'budget_expenses' AND column_name = 'created_by'
  ) THEN
    EXECUTE format('ALTER TABLE budget_expenses ADD COLUMN created_by %s REFERENCES users(id) ON DELETE SET NULL', user_id_type);
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = current_schema() AND table_name = 'budget_expenses' AND column_name = 'updated_by'
  ) THEN
    EXECUTE format('ALTER TABLE budget_expenses ADD COLUMN updated_by %s REFERENCES users(id) ON DELETE SET NULL', user_id_type);
  END IF;
END $$;

UPDATE budget_expenses
SET split_policy = COALESCE(split_policy, CASE WHEN cardinality(split_with) <= 1 THEN 'individual' ELSE 'equal' END),
    normalized_amount_byn = COALESCE(normalized_amount_byn, CASE WHEN currency = 'BYN' THEN amount ELSE NULL END),
    conversion_source = COALESCE(conversion_source, CASE WHEN currency = 'BYN' THEN 'identity' ELSE 'legacy-unknown' END),
    conversion_date = COALESCE(conversion_date, created_at::date),
    source_kind = COALESCE(source_kind,
      CASE
        WHEN item_type = 'transport' THEN 'transport'
        WHEN item_type = 'accommodation' THEN 'lodging'
        WHEN item_type = 'restaurant' THEN 'food'
        WHEN id LIKE 'route-fee-%' THEN 'activity'
        ELSE 'manual'
      END),
    source_id = COALESCE(source_id,
      CASE WHEN id LIKE 'route-fee-%' OR id LIKE 'route-plan-%' THEN id ELSE NULL END),
    created_by = COALESCE(created_by, paid_by),
    updated_by = COALESCE(updated_by, paid_by),
    updated_at = COALESCE(updated_at, created_at, now()),
    revision = COALESCE(revision, 1)
WHERE split_policy IS NULL
   OR conversion_source IS NULL
   OR conversion_date IS NULL
   OR source_kind IS NULL
   OR created_by IS NULL
   OR updated_by IS NULL
   OR updated_at IS NULL
   OR revision IS NULL;

ALTER TABLE budget_expenses
  ALTER COLUMN split_policy SET NOT NULL,
  ALTER COLUMN split_policy SET DEFAULT 'equal',
  ALTER COLUMN conversion_source SET NOT NULL,
  ALTER COLUMN conversion_source SET DEFAULT 'identity',
  ALTER COLUMN conversion_date SET NOT NULL,
  ALTER COLUMN conversion_date SET DEFAULT CURRENT_DATE,
  ALTER COLUMN source_kind SET NOT NULL,
  ALTER COLUMN source_kind SET DEFAULT 'manual',
  ALTER COLUMN updated_at SET NOT NULL,
  ALTER COLUMN updated_at SET DEFAULT now(),
  ALTER COLUMN revision SET NOT NULL,
  ALTER COLUMN revision SET DEFAULT 1;

ALTER TABLE budget_expenses DROP CONSTRAINT IF EXISTS budget_expenses_split_policy_038_check;
ALTER TABLE budget_expenses
  ADD CONSTRAINT budget_expenses_split_policy_038_check
  CHECK (split_policy IN ('equal', 'exact', 'percentage', 'individual')) NOT VALID;
ALTER TABLE budget_expenses VALIDATE CONSTRAINT budget_expenses_split_policy_038_check;

ALTER TABLE budget_expenses DROP CONSTRAINT IF EXISTS budget_expenses_source_kind_038_check;
ALTER TABLE budget_expenses
  ADD CONSTRAINT budget_expenses_source_kind_038_check
  CHECK (source_kind IN ('activity', 'transport', 'lodging', 'food', 'manual', 'reserve')) NOT VALID;
ALTER TABLE budget_expenses VALIDATE CONSTRAINT budget_expenses_source_kind_038_check;

ALTER TABLE budget_expenses DROP CONSTRAINT IF EXISTS budget_expenses_revision_038_check;
ALTER TABLE budget_expenses
  ADD CONSTRAINT budget_expenses_revision_038_check CHECK (revision >= 1) NOT VALID;
ALTER TABLE budget_expenses VALIDATE CONSTRAINT budget_expenses_revision_038_check;

CREATE UNIQUE INDEX IF NOT EXISTS budget_expenses_source_038_uidx
  ON budget_expenses(trip_id, source_kind, source_id)
  WHERE source_id IS NOT NULL;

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
    'CREATE TABLE IF NOT EXISTS budget_expense_allocations (
       expense_id TEXT NOT NULL REFERENCES budget_expenses(id) ON DELETE CASCADE,
       trip_id %s NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
       membership_id TEXT,
       participant_user_id TEXT NOT NULL,
       participant_name_snapshot TEXT NOT NULL,
       amount NUMERIC(14, 2) NOT NULL CHECK (amount >= 0),
       percentage NUMERIC(9, 4),
       created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
       updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
       PRIMARY KEY (expense_id, participant_user_id)
     )',
    trip_id_type
  );

  EXECUTE format(
    'CREATE TABLE IF NOT EXISTS budget_expense_audit (
       id BIGSERIAL PRIMARY KEY,
       trip_id %s NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
       expense_id TEXT NOT NULL,
       actor_user_id %s REFERENCES users(id) ON DELETE SET NULL,
       event_type TEXT NOT NULL CHECK (event_type IN (''create'', ''update'', ''delete'', ''linked-sync'')),
       revision INTEGER NOT NULL,
       snapshot_json JSONB NOT NULL DEFAULT ''{}''::jsonb,
       created_at TIMESTAMPTZ NOT NULL DEFAULT now()
     )',
    trip_id_type,
    user_id_type
  );
END $$;

CREATE INDEX IF NOT EXISTS budget_expense_allocations_trip_038_idx
  ON budget_expense_allocations(trip_id, participant_user_id, expense_id);
CREATE INDEX IF NOT EXISTS budget_expense_audit_trip_038_idx
  ON budget_expense_audit(trip_id, created_at DESC, id DESC);

WITH expanded AS (
  SELECT e.id AS expense_id,
         e.trip_id,
         e.amount,
         CASE WHEN cardinality(e.split_with) > 0 THEN participant.user_id ELSE e.paid_by::text END AS user_id
  FROM budget_expenses e
  LEFT JOIN LATERAL (
    SELECT value::text AS user_id FROM unnest(e.split_with) AS value
  ) participant ON cardinality(e.split_with) > 0
), ranked AS (
  SELECT expanded.*,
         count(*) OVER (PARTITION BY expense_id) AS participant_count,
         row_number() OVER (PARTITION BY expense_id ORDER BY user_id) AS participant_rank
  FROM expanded
  WHERE user_id IS NOT NULL
), allocated AS (
  SELECT ranked.*,
         floor((amount * 100) / participant_count) / 100 AS base_amount
  FROM ranked
)
INSERT INTO budget_expense_allocations (
  expense_id, trip_id, membership_id, participant_user_id,
  participant_name_snapshot, amount, percentage
)
SELECT a.expense_id,
       a.trip_id,
       tm.membership_id,
       a.user_id,
       COALESCE(u.name, 'Former participant'),
       a.base_amount + CASE WHEN a.participant_rank = 1
         THEN a.amount - (a.base_amount * a.participant_count)
         ELSE 0 END,
       round(100::numeric / a.participant_count, 4)
FROM allocated a
LEFT JOIN trip_members tm ON tm.trip_id = a.trip_id AND tm.user_id::text = a.user_id
LEFT JOIN users u ON u.id::text = a.user_id
ON CONFLICT (expense_id, participant_user_id) DO NOTHING;
