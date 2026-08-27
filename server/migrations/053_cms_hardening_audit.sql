CREATE TABLE IF NOT EXISTS public.admin_audit_log (
  id bigserial PRIMARY KEY,
  admin_id text NOT NULL DEFAULT '',
  admin_email text NOT NULL DEFAULT '',
  admin_role text NOT NULL DEFAULT '',
  action text NOT NULL,
  resource text NOT NULL,
  resource_id text NOT NULL DEFAULT '',
  before_json jsonb,
  after_json jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.admin_audit_log
  ADD COLUMN IF NOT EXISTS admin_id text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS admin_email text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS admin_role text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS action text,
  ADD COLUMN IF NOT EXISTS resource text,
  ADD COLUMN IF NOT EXISTS resource_id text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS before_json jsonb,
  ADD COLUMN IF NOT EXISTS after_json jsonb,
  ADD COLUMN IF NOT EXISTS created_at timestamptz NOT NULL DEFAULT now();

CREATE INDEX IF NOT EXISTS idx_admin_audit_log_created_at
  ON public.admin_audit_log (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_admin_audit_log_resource
  ON public.admin_audit_log (resource, resource_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_admin_audit_log_admin
  ON public.admin_audit_log (admin_id, created_at DESC);
