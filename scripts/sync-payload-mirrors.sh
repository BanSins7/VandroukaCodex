#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
ENV_FILE="${PAYLOAD_ENV_FILE:-$ROOT_DIR/client/.env.local}"

command -v psql >/dev/null || { echo "psql is required" >&2; exit 1; }
test -f "$ENV_FILE" || { echo "Missing Payload env file: $ENV_FILE" >&2; exit 1; }

set -a
# shellcheck disable=SC1090
source "$ENV_FILE"
set +a

: "${DATABASE_URL:?DATABASE_URL is required}"

psql "$DATABASE_URL" -v ON_ERROR_STOP=1 <<'SQL'
BEGIN;

INSERT INTO cms.app_users (
  external_id, email, name, avatar, is_verified, subscription_tier,
  is_banned, ban_reason, original_created_at, updated_at, created_at
)
SELECT
  u.id,
  u.email,
  COALESCE(NULLIF(u.name, ''), u.email),
  u.avatar,
  u.is_verified,
  CASE
    WHEN to_jsonb(u)->>'subscription_tier' IN ('FREE', 'PAID', 'ESCORT')
      THEN (to_jsonb(u)->>'subscription_tier')::cms.enum_app_users_subscription_tier
    ELSE 'FREE'::cms.enum_app_users_subscription_tier
  END,
  COALESCE((to_jsonb(u)->>'is_banned')::boolean, false),
  to_jsonb(u)->>'ban_reason',
  u.created_at::text,
  COALESCE(u.updated_at, u.created_at, now()),
  COALESCE(u.created_at, now())
FROM public.users u
ON CONFLICT (external_id) DO UPDATE SET
  email = EXCLUDED.email,
  name = EXCLUDED.name,
  avatar = EXCLUDED.avatar,
  is_verified = EXCLUDED.is_verified,
  subscription_tier = EXCLUDED.subscription_tier,
  is_banned = EXCLUDED.is_banned,
  ban_reason = EXCLUDED.ban_reason,
  original_created_at = EXCLUDED.original_created_at,
  updated_at = EXCLUDED.updated_at;

INSERT INTO cms.app_trips (
  external_id, name, description, owner_email, owner_name,
  start_date, end_date, total_budget, is_flagged, flag_reason,
  original_created_at, updated_at, created_at, _status
)
SELECT
  t.id,
  COALESCE(NULLIF(t.name, ''), 'Без названия'),
  t.description,
  u.email,
  u.name,
  t.start_date,
  t.end_date,
  t.total_budget,
  COALESCE((to_jsonb(t)->>'is_flagged')::boolean, false),
  to_jsonb(t)->>'flag_reason',
  t.created_at::text,
  COALESCE(t.updated_at, t.created_at, now()),
  COALESCE(t.created_at, now()),
  'published'::cms.enum_app_trips_status
FROM public.trips t
LEFT JOIN public.users u ON u.id = t.owner_id
ON CONFLICT (external_id) DO UPDATE SET
  name = EXCLUDED.name,
  description = EXCLUDED.description,
  owner_email = EXCLUDED.owner_email,
  owner_name = EXCLUDED.owner_name,
  start_date = EXCLUDED.start_date,
  end_date = EXCLUDED.end_date,
  total_budget = EXCLUDED.total_budget,
  original_created_at = EXCLUDED.original_created_at,
  updated_at = EXCLUDED.updated_at;

INSERT INTO cms.app_bookings (
  external_id, type, status, trip_name, user_email, user_name,
  details, original_created_at, updated_at, created_at
)
SELECT
  b.id,
  CASE
    WHEN b.type IN ('ticket', 'hotel', 'transfer', 'activity', 'food')
      THEN b.type::cms.enum_app_bookings_type
    ELSE 'other'::cms.enum_app_bookings_type
  END,
  CASE
    WHEN b.status IN ('pending', 'confirmed', 'cancelled', 'completed')
      THEN b.status::cms.enum_app_bookings_status
    ELSE 'pending'::cms.enum_app_bookings_status
  END,
  t.name,
  u.email,
  u.name,
  b.details_json::text,
  b.created_at::text,
  COALESCE(b.updated_at, b.created_at, now()),
  COALESCE(b.created_at, now())
FROM public.trip_bookings b
LEFT JOIN public.trips t ON t.id = b.trip_id
LEFT JOIN public.users u ON u.id = b.paid_by
ON CONFLICT (external_id) DO UPDATE SET
  type = EXCLUDED.type,
  status = EXCLUDED.status,
  trip_name = EXCLUDED.trip_name,
  user_email = EXCLUDED.user_email,
  user_name = EXCLUDED.user_name,
  details = EXCLUDED.details,
  original_created_at = EXCLUDED.original_created_at,
  updated_at = EXCLUDED.updated_at;

INSERT INTO cms.app_messages (
  external_id, text, type, is_deleted, trip_name,
  user_name, user_email, original_created_at, updated_at, created_at
)
SELECT
  m.id,
  m.text,
  CASE
    WHEN m.type IN ('user', 'system') THEN m.type::cms.enum_app_messages_type
    ELSE 'system'::cms.enum_app_messages_type
  END,
  COALESCE(m.is_deleted, false),
  t.name,
  COALESCE(m.user_name, u.name),
  u.email,
  m.created_at::text,
  COALESCE(m.edited_at, m.created_at, now()),
  COALESCE(m.created_at, now())
FROM public.messages m
LEFT JOIN public.trips t ON t.id = m.trip_id
LEFT JOIN public.users u ON u.id = m.user_id
ON CONFLICT (external_id) DO UPDATE SET
  text = EXCLUDED.text,
  type = EXCLUDED.type,
  is_deleted = EXCLUDED.is_deleted,
  trip_name = EXCLUDED.trip_name,
  user_name = EXCLUDED.user_name,
  user_email = EXCLUDED.user_email,
  original_created_at = EXCLUDED.original_created_at,
  updated_at = EXCLUDED.updated_at;

COMMIT;

SELECT 'app_users' AS mirror, count(*) AS rows FROM cms.app_users
UNION ALL SELECT 'app_trips', count(*) FROM cms.app_trips
UNION ALL SELECT 'app_bookings', count(*) FROM cms.app_bookings
UNION ALL SELECT 'app_messages', count(*) FROM cms.app_messages
ORDER BY mirror;
SQL
