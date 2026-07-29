# Directus and PostHog deployment

1. Fetch the latest `origin/deploy`, run existing client/server checks, take a verified PostgreSQL backup and upload-volume backup, and record the restore command.
2. Provision the Directus database role and schemas from `docs/directus-setup.md` as a manual DBA change. Do not apply it through application migrations.
3. Place `.env.directus` in the deployment secret location, never in the repository. Validate and start:

```bash
docker compose --env-file /secure/path/.env.directus -f docker-compose.directus.yml config
docker compose --env-file /secure/path/.env.directus -f docker-compose.directus.yml up -d
curl -fsS http://127.0.0.1:8055/server/ping
```

4. Put Directus behind an authenticated HTTPS Nginx location/subdomain; do not publish port 8055. Configure forwarded headers, rate limits, upload body limit, and proxy WebSocket support if later enabled.
5. Configure PostHog variables separately in client and server runtime environments, deploy application build/PM2 as normal, and confirm a consented staging event contains no sensitive properties.
6. Export and review Directus schema/policy snapshot after its staging setup; import only the same reviewed snapshot into production.

Backups: PostgreSQL includes Directus metadata when using the same database; back up `directus` and application schemas together. Back up the Directus volume/object storage separately. Encrypt backups, restrict restore access, define retention with operations, and test restoration into an isolated environment before first launch.
