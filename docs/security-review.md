# Directus and PostHog security review

Fixed by this integration: Directus is loopback-only by default, image version is pinned, public role is deny-by-default, browser analytics does not need a private key, analytics is consent-first/disabled locally, explicit masking and URL sanitation exist, and PostHog failure is non-blocking.

Pre-launch requirements: verify PostgreSQL backup and restore, create the least-privilege role, confirm Directus metadata is in `directus` not `public`, configure HTTPS reverse proxy with an internal subdomain plus VPN/Cloudflare Access/IP allowlist, enable Directus MFA/SSO, set strong bootstrap credentials, use production object storage/private media, set Nginx body size and proxy timeout limits, and configure no-wildcard CORS if a public API is ever enabled.

Remaining risks: Directus introspection can be costly on large tables; avoid exposing large/private data and do not add indexes without query evidence. Payload and Directus share PostgreSQL but operate different schemas; each requires its own migration/configuration lifecycle. Directus v12 created metadata in `public` when the obsolete `DB_SCHEMA` key was tested locally; the checked-in `DB_SEARCH_PATH` setting must be verified before production. PostHog Cloud is a processor/subprocessor decision requiring the organisation's privacy/legal approval.

No global application CSP/cookie/header changes were made. Existing Express headers and rate limiting remain authoritative.
