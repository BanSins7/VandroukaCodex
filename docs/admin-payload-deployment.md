# Payload Admin deployment and rollback

Payload at `/admin` is the sole supported admin UI. It reads operational data live from PostgreSQL and owns only administrator accounts, moderated blog posts, pages, FAQ, participants, championships, public events, opportunities, jury members, and Payload internal tables in schema `cms`. Directus must remain available only as a rollback option until Payload is verified in production; do not delete its schema or volume in this rollout.

## Required environment

Client/Next server:

- `DATABASE_URL`, `PAYLOAD_SECRET`, `SERVICE_TOKEN`, `NEXT_PUBLIC_APP_URL`.
- `NEXT_PUBLIC_POSTHOG_ENABLED`, `NEXT_PUBLIC_POSTHOG_KEY`, `NEXT_PUBLIC_POSTHOG_HOST` for consented browser capture.
- Server-only `POSTHOG_PROJECT_ID`, `POSTHOG_PERSONAL_API_KEY`, `POSTHOG_APP_HOST` for dashboard queries. The personal key requires query-read access only and must never use a `NEXT_PUBLIC_` name.

Express server:

- The same `DATABASE_URL` and `SERVICE_TOKEN`.
- `PUBLIC_APP_URL` must equal `NEXT_PUBLIC_APP_URL` so the password-reset email bridge accepts the reset origin.
- Gmail API variables documented in `server/.env.example`.

Nginx keeps the application's generic `/api/` proxy on Express, but Payload's
collection and authentication endpoints must be routed to Next before that
catch-all. Without this location, login/reset and collection edits return an
Express `404` even though `/admin` itself renders correctly:

```nginx
location ~* ^/api/(admin-users|blog-posts|faq-items|participants|championships|events|opportunities|jury-members|payload-preferences|payload-locked-documents)(/|$) {
    proxy_pass http://vandrouka_client;
    proxy_http_version 1.1;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-Host $host;
    proxy_set_header X-Real-IP $remote_addr;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto $scheme;
}
```

After any Nginx change, run `nginx -t`, reload it, and probe a Payload endpoint
through the public domain. An invalid login must return Payload `401`, not
Express `404`.

## First production rollout

1. Confirm the release commit is based on current `origin/deploy` and all required checks pass.
2. Back up PostgreSQL, uploads, active environment files, Nginx configuration, and the Directus Compose/volume configuration. Restore the database backup to a temporary database and verify it before proceeding.
3. Keep Directus running while deploying Payload. Do not route administrators away from the verified fallback yet.
4. Deploy normally. `deploy.sh` removes only Payload's `dev/-1` migration marker, applies `client/src/payload/migrations`, and copies legacy `public.blog_posts` into `cms.blog_posts` by slug. It does not delete source rows or mirror tables.
5. Restore access to the existing admin account with:

   ```bash
   cd /var/www/vandrouka-git/client
   npm run admin:reset-link -- --email admin@example.com
   ```

   This sends an expiring, one-time Payload reset link through the Gmail bridge. Do not create a second superadmin unless the original account is confirmed absent.
6. Open `/admin`, configure 2FA, and verify each role using separate test accounts. Only `superadmin` may see/manage administrators and the audit log.
7. Run the data reconciliation queries below and compare them with dashboard/resource totals. Verify CSV exports contain no password hashes, refresh/reset/verification tokens, OAuth IDs, TOTP secrets, embeddings, raw chunk content, or cache payloads.
8. Verify PostgreSQL charts with PostHog configured, unavailable, and deliberately misconfigured. PostgreSQL cards/charts must remain usable; PostHog must show a status instead of fabricated zeros.
9. Check the admin UI at `1440x900`, `1024x768`, and `390x844`; test login, reset-link expiry/reuse, 2FA, full CRUD for participants, championships, events, opportunities, blog, jury, and FAQ, jury-to-championship relationships, message soft-delete, escort status, news publishing, catalog update, RAG pending/retry, and audit entries.
10. Only after sign-off, remove the Directus route/service from the external Compose/Nginx deployment and reload Nginx. Preserve the Directus schema and volume. There is no Directus runtime dependency in this repository.

Legacy production databases may contain `public.trip_tasks` instead of `public.tasks`, and tables created by a DBA may still be owned by `postgres`. Migration `021_admin_legacy_tasks_compat.sql` exposes either task layout through `public.admin_trip_tasks`. Before deploy, verify the application role owns or has `SELECT, UPDATE` on `public.escort_requests`; if it is DBA-owned, transfer ownership to the application role after the backup rather than granting broad access to another role.

## Reconciliation

Run read-only SQL against the same production database:

```sql
SELECT count(*) FROM public.users;
SELECT count(*) FROM public.trips;
SELECT count(*) FROM public.trip_bookings;
SELECT count(*) FROM public.messages;
SELECT count(*) FROM public.trip_members;
SELECT count(*) FROM public.trip_invites;
SELECT count(*) FROM public.friendships;
SELECT count(*) FROM public.escort_requests;
SELECT count(*) FROM public.news_articles;
SELECT count(*) FROM public.location_catalog;
SELECT source, count(*) FROM public.knowledge_chunks GROUP BY source ORDER BY source;
SELECT status, count(*) FROM cms.blog_posts GROUP BY status ORDER BY status;
SELECT status, count(*) FROM cms.participants GROUP BY status ORDER BY status;
SELECT status, count(*) FROM cms.championships GROUP BY status ORDER BY status;
SELECT status, count(*) FROM cms.events GROUP BY status ORDER BY status;
SELECT status, count(*) FROM cms.opportunities GROUP BY status ORDER BY status;
SELECT status, count(*) FROM cms.jury_members GROUP BY status ORDER BY status;
SELECT page, count(*) FROM cms.faq_items GROUP BY page ORDER BY page;
```

Spot-check at least one trip through `GET /api/admin/resources/trips/:id` against route stops, route legs, budget categories/expenses, calendar events, tasks, bookings, members, and invitations in SQL. No `admin:sync` job is expected or supported after deployment.

## Directus retirement gate

Do not remove Directus until all of these hold:

- existing Payload admin login/reset/2FA works;
- role access and audit entries are correct;
- live counts and sampled records match SQL;
- blog submissions appear immediately in Payload moderation and approved posts render on the site;
- participants, championships, events, opportunities, jury members, and FAQ edits persist in `cms` and published records appear through the public Next APIs with frontend mock fallback still intact;
- catalog writes validate data and report RAG success/pending honestly;
- PostHog failure does not affect PostgreSQL analytics;
- PM2/Nginx remain stable through the observation window.

## Rollback

1. Restore the previous application commit and rebuild/restart Next/Express.
2. Re-enable the saved Directus Compose service and Nginx route if it was retired.
3. Do not run Payload migration `down` in production: compatibility rollback intentionally preserves admin/content data, and the foundation down migration is destructive.
4. Leave `cms` additions, legacy mirror tables, `public.blog_posts`, and the Directus schema/volume in place. They do not replace or mutate authoritative operational tables.
5. If a database restore is genuinely required, stop writers first and use the verified pre-deploy backup. Reconcile records created after the backup before any restore.

Record the failing commit, endpoint, role, affected record IDs, PM2/Nginx logs, and migration status. Do not claim rollback complete until login, representative reads, and public health checks pass.

The catalog retry control calls authenticated `POST /api/admin/content/catalog/:id/rag`. It never rewrites the catalog row; it only requests reindexing and appends the result to the administrator audit log.
