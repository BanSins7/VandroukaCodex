# Integration ledger

Historical merge context. Active rules live in `AGENTS.md`; Alesya rules live in `ALESYA_GUARDRAILS.md`. Inspect code before relying on an old entry.

Current reviewed `origin/deploy`: `64f0b1f`.

## 2026-07-31

- TZ prompt system (`68320b0` design): root instructions stay below 32 KiB; production/history moved to opt-in docs; package prompts contain only task-local scope/invariants/focused checks; completed packages 03/04 are regression contracts. `npm run qa:tz-prompts` guards critical markers, stale paths, code fences and size budgets. No product runtime, API, database, migration, provider or deployment behavior changed.
- Public guest planner (`15fbf4a`): localized `/planner` preview and authenticated `/planner/import`; anonymous preview persists no rows. Canonical Belarus POIs, five-place limit, OSRM-only metrics, honest null-metric degradation, HMAC draft, explicit import confirmation, and advisory-lock idempotency. No migration or onboarding/Alesya/booking/budget-ledger change.
- Isolated local QA (`bc8ee5e`): loopback PostgreSQL QA volume, deterministic fixtures and fake SMTP/push/OpenRouter/geocoder, safe environment guard, service readiness, two-client WebSocket smoke, sanitized artifacts, preserved volume by default, and `--destroy-data` for bounded deletion. Public active-route comparison strips locale prefixes consistently.
- Project Codex safety (`ea3b9d3`): `.codex/rules/vandrouka.rules` blocks production deploy/VPS copy and force push, prompts for risky database/email actions, and permits local checks. `npm run qa:codex-policy` verifies it.

## 2026-07-29

- Onboarding/workspace: no dashboard Alesya, booking, trip dropdown, or new-trip shortcut; trip-local Alesya; five transport tiles; four-second completion animation; blue attractions, orange hotels, red restaurants, black origin; compact navigation; estimates remain in the main budget ledger.
- Workspace repair: members leave shared trips; profile clutter removed; invite delivery awaited; budget totals up to `1,000,000`; multi-day scheduling; bounded calendar reorder/broadcast; server-backed city filter; Payload allowlisted edits and audit.
- Step-7 services: explicit food/lodging per attraction; food from `location_catalog`; lodging from bounded same-origin `POST /api/places/lodging`; no synthetic placeholders/prices; legacy compatibility; semantic geometry keys. Cost inventory: `docs/ai-and-onboarding-cost-audit.md`.
- Auth rejection: protected calls join one refresh. Refresh `401|403` clears sessions; network/timeout/malformed/`5xx` preserves session and reports failure.
- Locales: `ru|be|en|zh` shared by Next/Vite; URL locale wins; profile sync happens after auth navigation; failed PATCH keeps device locale; Payload admin remains Russian.
- OpenRouter-only Alesya: exact default `google/gemini-3.1-flash-lite`, model/provider fallback disabled, no Groq/HCNSEC/direct OpenAI.
- Migration `028_route_legs_transit_mode.sql`: internal `transit` allowed for product `mixed` routes.
- Secret containment: tracked production env files removed; only `.env.example` templates may be committed. Previously committed credentials require rotation.

## 2026-07-15 and earlier

- Auth redirect: successful password/email-code/restored-cookie/Google exchanges hydrate and leave `/auth`; locale sync waits until destination. Transient `/auth/me` does not revoke; explicit `401|403|404 missing user` may.
- Email: SMTP → Resend → Gmail API fallback. Provider failure never enables bypass. Migration `019_email_verification_challenges.sql` supports concurrent 15-minute code/link challenges and one-time consumption.
- Compatibility migrations: `022_email_verification_schema_compat.sql`, `023_user_profile_schema_compat.sql`, `024_trip_social_schema_compat.sql`, `025_trip_workspace_schema_compat.sql`, `026_uuid_production_baseline.sql`, and `027_calendar_event_id_compat.sql` preserve legacy UUID/TEXT data.
- Payload: `/admin` reads allowlisted operational data live from `public`, with role-limited actions, audit, TOTP, reset, and consent-qualified PostHog. No mirror collections. Directus is rollback-only.
- Payload routing: Next handles `/api/admin-users`, `/api/blog-posts`, `/api/faq-items`, `/api/payload-preferences`, and `/api/payload-locked-documents` before generic Express `/api/`.
- Landing: video hero, shorter mobile height, normalized typography, clipped overflow, `VITE_PLATFORM_URL`, restored blue visuals, and preserved safe auth routing.
- Historical commits: `66de77d`, `58d7bd6`, `375ef66`, `ef12cfe`, `bf93001`, `aec2196`, `c76467f`, `1772640`, `8ef20b1`, `43e4287`, `9731fc5`, `4c7caf0`, `4bd3af5`, `68d069e`, `f0fde97`, `3e85ec0`, `2e38195`, `81262ba`.

Append only meaningful behavior, active invariant changes, ownership, and compatibility impact; do not copy commit subjects alone.
