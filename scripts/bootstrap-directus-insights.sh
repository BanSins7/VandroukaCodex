#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
ENV_FILE="${DIRECTUS_ENV_FILE:-$ROOT_DIR/.env.directus}"
DIRECTUS_URL="${DIRECTUS_URL:-http://127.0.0.1:8055}"

command -v psql >/dev/null || { echo "psql is required" >&2; exit 1; }
test -f "$ENV_FILE" || { echo "Missing Directus env file: $ENV_FILE" >&2; exit 1; }

set -a
# shellcheck disable=SC1090
source "$ENV_FILE"
set +a

: "${DIRECTUS_DB_PORT:?DIRECTUS_DB_PORT is required}"
: "${DIRECTUS_DB_DATABASE:?DIRECTUS_DB_DATABASE is required}"
: "${DIRECTUS_DB_USER:?DIRECTUS_DB_USER is required}"
: "${DIRECTUS_DB_PASSWORD:?DIRECTUS_DB_PASSWORD is required}"

DB_HOST="${DIRECTUS_DB_HOST:-127.0.0.1}"
if [[ "$DB_HOST" == "host.docker.internal" ]]; then
  DB_HOST="127.0.0.1"
fi

export PGPASSWORD="$DIRECTUS_DB_PASSWORD"

psql \
  -h "$DB_HOST" \
  -p "$DIRECTUS_DB_PORT" \
  -U "$DIRECTUS_DB_USER" \
  -d "$DIRECTUS_DB_DATABASE" \
  -v ON_ERROR_STOP=1 <<'SQL'
DO $$
DECLARE
  dashboard_id uuid;
BEGIN
  SELECT id INTO dashboard_id
  FROM directus.directus_dashboards
  WHERE name = 'Content overview'
  ORDER BY date_created
  LIMIT 1;

  IF dashboard_id IS NULL THEN
    dashboard_id := gen_random_uuid();
    INSERT INTO directus.directus_dashboards (id, name, icon, note, color)
    VALUES (
      dashboard_id,
      'Content overview',
      'monitoring',
      'Local CMS content and catalog health. Product funnels and retention live in PostHog.',
      '#2D6CDF'
    );
  END IF;

  UPDATE directus.directus_panels SET
    icon = 'functions', color = '#2D6CDF', show_header = true,
    type = 'metric', position_x = 1, position_y = 1, width = 6, height = 2,
    options = '{"collection":"location_catalog","field":"id","function":"count"}'::json
  WHERE dashboard = dashboard_id AND name = 'Catalog places';
  IF NOT FOUND THEN
    INSERT INTO directus.directus_panels
      (id, dashboard, name, icon, color, show_header, type, position_x, position_y, width, height, options)
    VALUES
      (gen_random_uuid(), dashboard_id, 'Catalog places', 'functions', '#2D6CDF', true, 'metric', 1, 1, 6, 2,
       '{"collection":"location_catalog","field":"id","function":"count"}'::json);
  END IF;

  UPDATE directus.directus_panels SET
    icon = 'check_circle', color = '#22A06B', show_header = true,
    type = 'metric', position_x = 7, position_y = 1, width = 6, height = 2,
    options = '{"collection":"location_catalog","field":"id","function":"count","filter":{"is_active":{"_eq":true}}}'::json
  WHERE dashboard = dashboard_id AND name = 'Active places';
  IF NOT FOUND THEN
    INSERT INTO directus.directus_panels
      (id, dashboard, name, icon, color, show_header, type, position_x, position_y, width, height, options)
    VALUES
      (gen_random_uuid(), dashboard_id, 'Active places', 'check_circle', '#22A06B', true, 'metric', 7, 1, 6, 2,
       '{"collection":"location_catalog","field":"id","function":"count","filter":{"is_active":{"_eq":true}}}'::json);
  END IF;

  UPDATE directus.directus_panels SET
    icon = 'article', color = '#7C3AED', show_header = true,
    type = 'metric', position_x = 13, position_y = 1, width = 6, height = 2,
    options = '{"collection":"news_articles","field":"id","function":"count"}'::json
  WHERE dashboard = dashboard_id AND name = 'News articles';
  IF NOT FOUND THEN
    INSERT INTO directus.directus_panels
      (id, dashboard, name, icon, color, show_header, type, position_x, position_y, width, height, options)
    VALUES
      (gen_random_uuid(), dashboard_id, 'News articles', 'article', '#7C3AED', true, 'metric', 13, 1, 6, 2,
       '{"collection":"news_articles","field":"id","function":"count"}'::json);
  END IF;

  UPDATE directus.directus_panels SET
    icon = 'photo_library', color = '#D97706', show_header = true,
    type = 'metric', position_x = 19, position_y = 1, width = 6, height = 2,
    options = '{"collection":"location_catalog_photos","field":"catalog_id","function":"count"}'::json
  WHERE dashboard = dashboard_id AND name = 'Catalog photos';
  IF NOT FOUND THEN
    INSERT INTO directus.directus_panels
      (id, dashboard, name, icon, color, show_header, type, position_x, position_y, width, height, options)
    VALUES
      (gen_random_uuid(), dashboard_id, 'Catalog photos', 'photo_library', '#D97706', true, 'metric', 19, 1, 6, 2,
       '{"collection":"location_catalog_photos","field":"catalog_id","function":"count"}'::json);
  END IF;

  UPDATE directus.directus_panels SET
    icon = 'donut_large', color = '#2D6CDF', show_header = true,
    note = 'Catalog distribution by normalized category',
    type = 'pie-chart', position_x = 1, position_y = 3, width = 12, height = 10,
    options = '{"collection":"location_catalog","column":"category","function":"count","donut":true,"showLabels":true,"legend":"right","decimals":0}'::json
  WHERE dashboard = dashboard_id AND name = 'Places by category';
  IF NOT FOUND THEN
    INSERT INTO directus.directus_panels
      (id, dashboard, name, icon, color, show_header, note, type, position_x, position_y, width, height, options)
    VALUES
      (gen_random_uuid(), dashboard_id, 'Places by category', 'donut_large', '#2D6CDF', true,
       'Catalog distribution by normalized category', 'pie-chart', 1, 3, 12, 10,
       '{"collection":"location_catalog","column":"category","function":"count","donut":true,"showLabels":true,"legend":"right","decimals":0}'::json);
  END IF;

  UPDATE directus.directus_panels SET
    icon = 'show_chart', color = '#2D6CDF', show_header = true,
    note = 'Published news records grouped by day',
    type = 'time-series', position_x = 13, position_y = 3, width = 12, height = 10,
    options = '{"collection":"news_articles","function":"count","precision":"day","dateField":"published_at","valueField":"id","range":"auto","decimals":0,"curveType":"smooth","fillType":"gradient","missingData":"0","showXAxis":true,"showYAxis":true}'::json
  WHERE dashboard = dashboard_id AND name = 'News publishing timeline';
  IF NOT FOUND THEN
    INSERT INTO directus.directus_panels
      (id, dashboard, name, icon, color, show_header, note, type, position_x, position_y, width, height, options)
    VALUES
      (gen_random_uuid(), dashboard_id, 'News publishing timeline', 'show_chart', '#2D6CDF', true,
       'Published news records grouped by day', 'time-series', 13, 3, 12, 10,
       '{"collection":"news_articles","function":"count","precision":"day","dateField":"published_at","valueField":"id","range":"auto","decimals":0,"curveType":"smooth","fillType":"gradient","missingData":"0","showXAxis":true,"showYAxis":true}'::json);
  END IF;
END $$;
SQL

DASHBOARD_ID="$(
  psql -h "$DB_HOST" -p "$DIRECTUS_DB_PORT" -U "$DIRECTUS_DB_USER" -d "$DIRECTUS_DB_DATABASE" \
    -Atc "SELECT id FROM directus.directus_dashboards WHERE name = 'Content overview' ORDER BY date_created LIMIT 1"
)"

echo "Directus Insights ready: $DIRECTUS_URL/admin/insights/$DASHBOARD_ID"
