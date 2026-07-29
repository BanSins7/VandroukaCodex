# Directus and PostHog rollback

Rollback does not require deleting application data.

To stop Directus, remove its reverse-proxy route, then run `docker compose --env-file /secure/path/.env.directus -f docker-compose.directus.yml down`. This stops the container but preserves its media volume and PostgreSQL metadata for audit/restart. Revoke the Directus database role only after a change-management decision; do not drop schemas/tables as an incident shortcut.

To disable browser PostHog, deploy `NEXT_PUBLIC_POSTHOG_ENABLED=false` and `NEXT_PUBLIC_POSTHOG_SESSION_REPLAY=false`. To disable server capture, deploy `POSTHOG_ENABLED=false` and restart the server. Existing application requests continue normally; no migration is required. Remove any Directus reverse-proxy route and retain dashboard/snapshot exports outside the app database if PostHog project cleanup is required.

If a Directus policy misconfiguration is suspected, immediately block its proxy access and revoke/rotate its database credential; restore the approved schema snapshot only after verifying the backup point. If any schema change was separately approved, use its documented rollback plan—not a destructive broad rollback.
