# Directus setup

Directus is deliberately separate from the repository's existing PostgreSQL compose stack.

```bash
cp .env.directus.example .env.directus
# fill values outside version control, then create the least-privilege role below
docker compose --env-file .env.directus -f docker-compose.directus.yml config
docker compose --env-file .env.directus -f docker-compose.directus.yml up -d
curl -fsS http://127.0.0.1:8055/server/ping
```

Do not use the local-example `vandrouka` owner in production. Run the following manually as a database owner after backup; set the password through the deployment secret manager, not this document.

```sql
CREATE ROLE vandrouka_directus LOGIN PASSWORD 'set-outside-git' NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT;
CREATE SCHEMA IF NOT EXISTS directus AUTHORIZATION vandrouka_directus;
CREATE SCHEMA IF NOT EXISTS cms_safe;
GRANT USAGE ON SCHEMA public, directus, cms_safe TO vandrouka_directus;
GRANT CREATE ON SCHEMA directus TO vandrouka_directus;
GRANT SELECT, INSERT, UPDATE ON public.news_articles, public.location_catalog TO vandrouka_directus;
GRANT SELECT ON public.location_catalog_photos TO vandrouka_directus;
CREATE OR REPLACE VIEW cms_safe.support_users AS
  SELECT id, email, name, avatar, is_verified, created_at, profile_complete, onboarding_step, deleted_at
  FROM public.users;
REVOKE ALL ON public.users, public.refresh_tokens, public.schema_migrations FROM vandrouka_directus;
DO $$
BEGIN
  IF to_regclass('public.email_verification_challenges') IS NOT NULL THEN
    EXECUTE 'REVOKE ALL ON public.email_verification_challenges FROM vandrouka_directus';
  END IF;
END $$;
GRANT SELECT ON cms_safe.support_users TO vandrouka_directus;
```

`DB_SEARCH_PATH__0=directus`, `DB_SEARCH_PATH__1=public`, and `DB_SEARCH_PATH__2=cms_safe` are required: Directus v12 stores metadata in the first schema, discovers explicitly granted application tables in the second, and exposes only redacted support views from the third. Verify `directus_users` is in `directus` before import. Local filesystem uploads use a named Docker volume for development only. Production must use a non-ephemeral S3/R2-compatible adapter, a private bucket, MIME/size restrictions, and backup coverage before allowing media uploads.

The container-level limiter defaults to 250 requests per 60 seconds. This allows the Admin SPA to finish its initial resource burst without `REQUESTS_EXCEEDED` while retaining basic protection. Apply stricter public rate limits at Nginx, where login and API paths can be limited independently.

Bootstrap the local Insights dashboard after Directus is healthy:

```bash
./scripts/bootstrap-directus-insights.sh
```

Open the resulting **Content overview** dashboard under `http://127.0.0.1:8055/admin/insights`. It contains catalog, active-place, news, and photo counters, a category donut chart, and a news publishing timeline. The script is idempotent and updates panels by dashboard/name.

Revenue, MRR, trial, churn, payments, and product-retention dashboards are not created: there is no authoritative subscription/payment event data, and product analytics belongs in PostHog. Never infer these metrics from UI tier state.

Payload's legacy `app-*` collections are mirror tables in the separate `cms` schema. Populate or refresh them explicitly after the Payload schema exists:

```bash
cd client
npm run admin:sync
```

The sync is an idempotent upsert from authoritative `public.users`, `public.trips`, `public.trip_bookings`, and `public.messages`. It never deletes source or mirror rows.
