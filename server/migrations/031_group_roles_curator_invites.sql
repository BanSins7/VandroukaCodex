-- Prompt 09: secure group membership, invite lifecycle, and curator assignments.
-- Append-only and compatible with both historical TEXT IDs and UUID production IDs.

ALTER TABLE trips
  ADD COLUMN IF NOT EXISTS group_status TEXT NOT NULL DEFAULT 'active',
  ADD COLUMN IF NOT EXISTS group_status_changed_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS group_archived_at TIMESTAMPTZ;

ALTER TABLE trips DROP CONSTRAINT IF EXISTS trips_group_status_031_check;
ALTER TABLE trips
  ADD CONSTRAINT trips_group_status_031_check
  CHECK (group_status IN ('active', 'closed', 'archived')) NOT VALID;
ALTER TABLE trips VALIDATE CONSTRAINT trips_group_status_031_check;

-- Preserve every membership while making the owner the sole organizer.
INSERT INTO trip_members (trip_id, user_id, role, joined_at, status)
SELECT id, owner_id, 'organizer', COALESCE(created_at, now()), 'ready'
FROM trips
ON CONFLICT (trip_id, user_id) DO UPDATE SET role = 'organizer';

UPDATE trip_members tm
SET role = 'member'
FROM trips t
WHERE tm.trip_id = t.id
  AND tm.user_id <> t.owner_id
  AND tm.role <> 'member';

ALTER TABLE trip_members DROP CONSTRAINT IF EXISTS trip_members_role_031_check;
ALTER TABLE trip_members
  ADD CONSTRAINT trip_members_role_031_check
  CHECK (role IN ('organizer', 'member')) NOT VALID;
ALTER TABLE trip_members VALIDATE CONSTRAINT trip_members_role_031_check;

CREATE UNIQUE INDEX IF NOT EXISTS trip_members_one_organizer_031_idx
  ON trip_members (trip_id)
  WHERE role = 'organizer';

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
    'CREATE TABLE IF NOT EXISTS trip_group_invites (
       id TEXT PRIMARY KEY,
       trip_id %s NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
       email TEXT,
       role TEXT NOT NULL DEFAULT ''member'' CHECK (role = ''member''),
       token_hash TEXT UNIQUE,
       status TEXT NOT NULL DEFAULT ''pending''
         CHECK (status IN (''pending'', ''accepted'', ''declined'', ''revoked'', ''expired'')),
       expires_at TIMESTAMPTZ NOT NULL,
       created_by %s REFERENCES users(id) ON DELETE SET NULL,
       accepted_by %s REFERENCES users(id) ON DELETE SET NULL,
       responded_by %s REFERENCES users(id) ON DELETE SET NULL,
       accepted_at TIMESTAMPTZ,
       responded_at TIMESTAMPTZ,
       revoked_at TIMESTAMPTZ,
       created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
       updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
     )',
    trip_id_type,
    user_id_type,
    user_id_type,
    user_id_type
  );

  EXECUTE format(
    'CREATE TABLE IF NOT EXISTS trip_curator_assignments (
       id TEXT PRIMARY KEY,
       trip_id %s NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
       user_id %s NOT NULL REFERENCES users(id) ON DELETE CASCADE,
       assigned_by TEXT NOT NULL,
       status TEXT NOT NULL DEFAULT ''active''
         CHECK (status IN (''active'', ''revoked'', ''expired'')),
       starts_at TIMESTAMPTZ NOT NULL DEFAULT now(),
       ends_at TIMESTAMPTZ,
       revoked_at TIMESTAMPTZ,
       created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
       updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
       CHECK (ends_at IS NULL OR ends_at > starts_at)
     )',
    trip_id_type,
    user_id_type
  );

  EXECUTE format(
    'CREATE TABLE IF NOT EXISTS trip_group_audit (
       id BIGSERIAL PRIMARY KEY,
       trip_id %s NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
       actor_user_id %s REFERENCES users(id) ON DELETE SET NULL,
       actor_kind TEXT NOT NULL CHECK (actor_kind IN (''user'', ''admin'', ''system'')),
       actor_ref TEXT,
       event_type TEXT NOT NULL,
       target_ref TEXT,
       details_json JSONB NOT NULL DEFAULT ''{}''::jsonb,
       created_at TIMESTAMPTZ NOT NULL DEFAULT now()
     )',
    trip_id_type,
    user_id_type
  );
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS trip_group_invites_active_email_031_idx
  ON trip_group_invites (trip_id, lower(email))
  WHERE email IS NOT NULL AND status = 'pending';

CREATE INDEX IF NOT EXISTS trip_group_invites_trip_status_031_idx
  ON trip_group_invites (trip_id, status, expires_at);

CREATE UNIQUE INDEX IF NOT EXISTS trip_curator_active_031_idx
  ON trip_curator_assignments (trip_id, user_id)
  WHERE status = 'active';

CREATE INDEX IF NOT EXISTS trip_curator_user_scope_031_idx
  ON trip_curator_assignments (user_id, status, starts_at, ends_at);

CREATE INDEX IF NOT EXISTS trip_group_audit_trip_031_idx
  ON trip_group_audit (trip_id, created_at DESC);

-- Legacy invite rows remain in trip_invites unchanged. Copy them into the
-- canonical lifecycle table without copying a raw token into the hash column.
-- A pending legacy row reserves a slot and must be resent to obtain a new link.
INSERT INTO trip_group_invites (
  id, trip_id, email, role, token_hash, status, expires_at,
  created_by, created_at, updated_at
)
SELECT
  'legacy-' || md5(ti.trip_id::text || ':' || lower(ti.email)),
  ti.trip_id,
  lower(ti.email),
  'member',
  NULL,
  CASE
    WHEN ti.status = 'accepted' THEN 'accepted'
    WHEN ti.status = 'declined' THEN 'declined'
    WHEN ti.status = 'revoked' THEN 'revoked'
    WHEN ti.status = 'pending' AND ti.sent_at + interval '7 days' > now() THEN 'pending'
    ELSE 'expired'
  END,
  GREATEST(ti.sent_at + interval '7 days', now()),
  t.owner_id,
  ti.sent_at,
  now()
FROM trip_invites ti
JOIN trips t ON t.id = ti.trip_id
ON CONFLICT (id) DO NOTHING;

CREATE OR REPLACE VIEW admin_trip_group_capacity AS
SELECT
  t.id AS trip_id,
  t.name,
  t.group_status,
  COUNT(DISTINCT tm.user_id) AS accepted_participants,
  COUNT(DISTINCT gi.id) FILTER (
    WHERE gi.status = 'pending' AND gi.expires_at > now()
  ) AS reserved_invites,
  COUNT(DISTINCT tm.user_id) > 8 AS legacy_over_capacity,
  COUNT(DISTINCT tm.user_id) >= 8 AS blocked_for_new_members
FROM trips t
LEFT JOIN trip_members tm ON tm.trip_id = t.id
LEFT JOIN trip_group_invites gi ON gi.trip_id = t.id
GROUP BY t.id, t.name, t.group_status;
