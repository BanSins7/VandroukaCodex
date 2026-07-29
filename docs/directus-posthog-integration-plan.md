# Directus and PostHog integration plan

## Current architecture

Vandrouka is a TypeScript monorepo: Next.js 15/React 19 client, an Express 4 API using `pg`, and PostgreSQL 16. The server owns app migrations in `server/migrations`; it has custom JWT/refresh-token authentication, while Next Auth.js bridges Google OAuth. Nginx and PM2 serve production. Docker Compose currently provisions local PostgreSQL only. Payload CMS 3 is already embedded in Next.js and uses its own `cms` schema; it must remain intact.

There was no existing product-analytics SDK, event table, error tracker, CI configuration, RLS policy, view, materialized view, trigger, stored procedure, or PostgreSQL enum in the inspected local schema.

## Proposed architecture

```text
Next.js client ── existing API ── Express business/auth API ── PostgreSQL public
      │                                         │                   ├─ cms (Payload)
      │                                         └─ PostHog Node      └─ directus (Directus metadata)
      ├─ PostHog JS (only after consent) ── PostHog Cloud
      └─ Directus public API: none initially

Directus (private HTTPS proxy/VPN) ── least-privilege PostgreSQL role
```

Directus is an internal operations/content tool only. It does not replace Express, Auth.js, Payload, application authorization, payments, or public APIs. PostHog Cloud is the initial recommendation; the host is environment-configurable for a future self-hosted deployment.

## Delivery stages

1. Create a verified PostgreSQL backup and a separate least-privilege role. Create `directus` and `cms_safe` schemas; do not use an application owner/superuser.
2. Start Directus privately using `docker-compose.directus.yml`; it owns only its metadata schema.
3. Expose and permission only the allowlisted collections in `docs/directus-data-access.md`. Configure roles via an exported Directus schema snapshot before production.
4. Configure a PostHog Cloud project, set environment variables, approve consent copy, and enable analytics. Session replay remains off by default.

## Known risk discovered during local verification

Directus v12 uses a PostgreSQL `DB_SEARCH_PATH` array, not `DB_SCHEMA`. A first local test made 33 `directus_*` metadata tables in the local `public` schema because `DB_SCHEMA` was ignored. They were not removed (no destructive action); no application table was altered. The checked-in compose file uses `DB_SEARCH_PATH__0=directus` and `DB_SEARCH_PATH__1=public`. Production must be started only after a backup and a `directus` schema exists, then verified with `SELECT table_schema FROM information_schema.tables WHERE table_name = 'directus_users';`.

See the companion setup, access, privacy, security, deployment, and rollback documents before enabling either service.
