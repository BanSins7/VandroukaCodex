-- Payment/billing foundation for WebPay + ERIP/card checkout.
-- Provider credentials are intentionally not stored in the database.

ALTER TABLE trips
  ADD COLUMN IF NOT EXISTS billing_mode TEXT NOT NULL DEFAULT 'individual';

ALTER TABLE trips DROP CONSTRAINT IF EXISTS trips_billing_mode_048_check;
ALTER TABLE trips
  ADD CONSTRAINT trips_billing_mode_048_check
  CHECK (billing_mode IN ('unselected', 'organizer', 'individual')) NOT VALID;
ALTER TABLE trips VALIDATE CONSTRAINT trips_billing_mode_048_check;

UPDATE trips
SET billing_mode = 'individual'
WHERE billing_mode = 'unselected';

ALTER TABLE trips ALTER COLUMN billing_mode SET DEFAULT 'individual';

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
    'CREATE TABLE IF NOT EXISTS billing_payments (
       id TEXT PRIMARY KEY,
       user_id %s REFERENCES users(id) ON DELETE SET NULL,
       payer_user_ref TEXT NOT NULL,
       trip_id %s REFERENCES trips(id) ON DELETE SET NULL,
       target_kind TEXT NOT NULL CHECK (target_kind IN (''user'', ''trip'')),
       plan_tier TEXT NOT NULL CHECK (plan_tier IN (''PAID'', ''ESCORT'')),
       billing_period TEXT NOT NULL CHECK (billing_period IN (''monthly'', ''annual'')),
       payment_method TEXT NOT NULL CHECK (payment_method IN (''card'', ''erip'')),
       provider TEXT NOT NULL CHECK (provider IN (''mock'', ''webpay'')),
       provider_payment_id TEXT,
       idempotency_key TEXT NOT NULL UNIQUE,
       amount_minor BIGINT NOT NULL CHECK (amount_minor > 0),
       currency TEXT NOT NULL DEFAULT ''BYN'' CHECK (currency = ''BYN''),
       status TEXT NOT NULL DEFAULT ''pending''
         CHECK (status IN (''pending'', ''processing'', ''paid'', ''failed'', ''cancelled'', ''refunded'')),
       provider_payload_json JSONB NOT NULL DEFAULT ''{}''::jsonb,
       metadata_json JSONB NOT NULL DEFAULT ''{}''::jsonb,
       created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
       updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
       paid_at TIMESTAMPTZ,
       refunded_at TIMESTAMPTZ,
       -- User/trip foreign keys are nullable after deletion so the payment ledger survives.
       -- payer_user_ref keeps the original internal payer identifier for reconciliation.
       CHECK ((target_kind = ''user'' AND trip_id IS NULL) OR target_kind = ''trip'')
     )',
    user_id_type,
    trip_id_type
  );

  EXECUTE format(
    'CREATE TABLE IF NOT EXISTS billing_subscriptions (
       id TEXT PRIMARY KEY,
       subject_kind TEXT NOT NULL CHECK (subject_kind IN (''user'', ''trip'')),
       user_id %s REFERENCES users(id) ON DELETE CASCADE,
       trip_id %s REFERENCES trips(id) ON DELETE CASCADE,
       tier TEXT NOT NULL CHECK (tier IN (''PAID'', ''ESCORT'')),
       status TEXT NOT NULL DEFAULT ''active'' CHECK (status IN (''active'', ''cancelled'', ''expired'')),
       current_period_start TIMESTAMPTZ NOT NULL,
       current_period_end TIMESTAMPTZ NOT NULL,
       source_payment_id TEXT REFERENCES billing_payments(id) ON DELETE SET NULL,
       auto_renew BOOLEAN NOT NULL DEFAULT false,
       created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
       updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
       cancelled_at TIMESTAMPTZ,
       CHECK (
         (subject_kind = ''user'' AND user_id IS NOT NULL AND trip_id IS NULL)
         OR
         (subject_kind = ''trip'' AND trip_id IS NOT NULL AND user_id IS NULL)
       ),
       CHECK (current_period_end > current_period_start)
     )',
    user_id_type,
    trip_id_type
  );

  EXECUTE format(
    'CREATE TABLE IF NOT EXISTS billing_tester_privileges (
       user_id %s PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
       can_override BOOLEAN NOT NULL DEFAULT true,
       note TEXT,
       expires_at TIMESTAMPTZ,
       created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
       updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
     )',
    user_id_type
  );

  EXECUTE format(
    'CREATE TABLE IF NOT EXISTS billing_audit_log (
       id BIGSERIAL PRIMARY KEY,
       actor_user_id %s REFERENCES users(id) ON DELETE SET NULL,
       action TEXT NOT NULL,
       target_kind TEXT NOT NULL,
       target_ref TEXT NOT NULL,
       details_json JSONB NOT NULL DEFAULT ''{}''::jsonb,
       created_at TIMESTAMPTZ NOT NULL DEFAULT now()
     )',
    user_id_type
  );
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS billing_payments_provider_payment_048_idx
  ON billing_payments (provider, provider_payment_id)
  WHERE provider_payment_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS billing_payments_user_created_048_idx
  ON billing_payments (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS billing_payments_trip_created_048_idx
  ON billing_payments (trip_id, created_at DESC)
  WHERE trip_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS billing_payments_status_048_idx
  ON billing_payments (status, updated_at DESC);

CREATE TABLE IF NOT EXISTS billing_payment_events (
  id BIGSERIAL PRIMARY KEY,
  payment_id TEXT NOT NULL REFERENCES billing_payments(id) ON DELETE CASCADE,
  provider_event_id TEXT,
  event_type TEXT NOT NULL,
  payload_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS billing_payment_events_provider_event_048_idx
  ON billing_payment_events (provider_event_id)
  WHERE provider_event_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS billing_payment_events_payment_048_idx
  ON billing_payment_events (payment_id, created_at DESC);

CREATE UNIQUE INDEX IF NOT EXISTS billing_subscriptions_active_user_048_idx
  ON billing_subscriptions (user_id)
  WHERE subject_kind = 'user' AND status = 'active';
CREATE UNIQUE INDEX IF NOT EXISTS billing_subscriptions_active_trip_048_idx
  ON billing_subscriptions (trip_id)
  WHERE subject_kind = 'trip' AND status = 'active';
CREATE INDEX IF NOT EXISTS billing_subscriptions_expiry_048_idx
  ON billing_subscriptions (status, current_period_end);
CREATE INDEX IF NOT EXISTS billing_audit_created_048_idx
  ON billing_audit_log (created_at DESC);

COMMENT ON COLUMN trips.billing_mode IS
  'organizer = one organizer payment unlocks the whole trip/group; individual = each participant uses their own paid subscription; unselected is retained only for legacy compatibility';
