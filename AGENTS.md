# Vandrouka Agent Operating Guide

Canonical instructions for Codex and other coding agents working in this repository. Read before inspecting or changing code. Update this file in the same commit whenever architecture, behavior, deployment, migrations, provider contracts, or required tests change.

## Start Every Task Here

1. Run `git status --short --branch` and preserve unrelated local changes.
2. Run `git fetch origin` and compare `HEAD...origin/deploy` before editing.
3. Read relevant contracts:
   - Alesya, routes, RAG, booking, chat: `ALESYA_GUARDRAILS.md`
   - Release and production QA: `QA_RELEASE.md` and latest `QA_RELEASE_REPORT_*.md`
   - Historical merge context: `PERSONAL_SESSION_PROFILE_HANDOFF.md`
4. Inspect implementation before assuming handoff text is current.
5. State which subsystem owns proposed behavior before changing shared code.
6. After changes, run subsystem checks listed below and update this file when contract changed.

Do not begin from stale assumptions. `deploy` changes often and multiple agents edit overlapping surfaces.

## Non-Negotiable Safety Rules

- Never revert, overwrite, stage, or commit unrelated user/team changes.
- Never force-push. Production branch is `deploy`; use fast-forward-safe fetch/pull.
- Never commit `.env`, API keys, OAuth secrets, passwords, private keys, database dumps, uploads, or production data.
- Never delete or rewrite production data. Back up database/files before migrations or risky deploys.
- Never weaken authentication to hide provider failure. Temporary verification bypass must remain disabled outside an explicitly approved demo window.
- Never trust model-generated coordinates, prices, schedules, availability, URLs, or executable actions without deterministic validation.
- Never render an action-looking button without valid executable payload and visible failure state.
- Never use `[0,0]`, arbitrary Minsk fallback, fake prices, mock hotels, or foreign points as Belarus tourist POIs.
- Never mark work complete without testing affected desktop/mobile, localized routes, API behavior, and persistence.

## Repository Shape

- `client/`: Next.js 15 App Router, Auth.js bridge, dashboard, onboarding, trip workspace, Alesya UI/actions, Payload routes.
- `server/`: Express API, PostgreSQL, migrations, catalog/RAG, transactional email, WebSocket chat, trip synchronization.
- `server/landing/`: Vite marketing landing served by Express.
- `qa/`: release, API, provider, Alesya, and browser checks.
- `server/migrations/`: append-only production migrations.

Expected services:

- Next.js: `127.0.0.1:3000`
- Express: `0.0.0.0:4000`
- PostgreSQL: `127.0.0.1:5432` in production
- Nginx: public `80/443`
- OTP: `127.0.0.1:8080` when transport routing enabled

Public app: `https://beltripplanner.com`.

Routing layers:

- Browser Next APIs: `/api/*`
- Express proxy: `/remote-api/*` where used by client
- Express direct API internally: `http://127.0.0.1:4000/api/*`
- WebSocket: `/ws`
- Locales: `/ru`, `/en`, `/be`, `/zh`; middleware rewrites must preserve public scheme/host behind Nginx.

## Ownership Boundaries

### Personal Session and Profile

Owns trips list shell, news, friends, profile/settings, navigation, mobile shell, and dashboard Alesya overlay. Preserve route-specific URLs. Profile UI was deliberately simplified; do not restore removed travel-preference clutter without product approval.

Primary files:

- `client/src/screens/PersonalSessionPage.tsx`
- `client/src/screens/ProfileScreen.tsx`
- `client/src/components/DashboardShell.tsx`
- `client/src/store/profileStore.ts`
- `client/src/store/friendsStore.ts`

### Trip Creation / Onboarding

Owns creation state, departure, dates, interests, route selection, transport, budget, summary, recovery, and transition into trip workspace. Foreign cities are allowed as departure/return/pickup/transit, not tourist POIs.

### Public Guest Planner

Owns the anonymous localized `/planner` preview and authenticated `/planner/import` confirmation, the narrow `/api/guest-planner/catalog|preview|import` facade, and session-only guest draft recovery. Anonymous preview never creates a user, trip, membership, route, or budget row. Canonical Belarus POIs are revalidated server-side with a hard five-place limit; foreign departure is transit-only. Route metrics come only from the configured OSRM response and degrade to a textual itinerary with null geometry, distance, and duration when geocoding or routing is unavailable. Import requires authentication, explicit confirmation, and an unexpired HMAC-signed draft; the draft UUID plus a transaction advisory lock makes retry/concurrent import create at most one trip. This subsystem must not reuse or change authorized onboarding, Alesya mutation, booking, or budget-ledger behavior. No database migration is required.

Primary files: `client/src/components/guest-planner/*`, `client/src/lib/guestPlanner.ts`, `server/src/guestPlanner/*`, and `qa/e2e/guest-planner.spec.mjs`.

### Trip Workspace

Owns discussion, route, locations, budget, calendar, tasks, settings, members, and cross-section synchronization. Server DB is source of truth. Booking is no longer a user-facing section; legacy booking tables/endpoints remain read-compatible until a separate data-retention decision.

### Alesya / RAG

Owns intent, scope, retrieval, route mutation, live services, budget/schedule guards, widgets, and shared chat persistence. Full contract lives in `ALESYA_GUARDRAILS.md`; changes there require same-commit documentation update.

### Payload Admin and Analytics

Payload at `/admin` is the only supported administrator UI. PostgreSQL `public` tables remain the source of truth for users, trips, routes, budgets, calendars, tasks, bookings, messages, memberships, invites, friends, escort requests, news, catalog, and RAG status. Admin APIs use explicit resource/field allowlists; never restore mirror collections or `admin:sync`. Failed catalog reindexing is retried only through authenticated `POST /api/admin/content/catalog/:id/rag`; it records an audit entry and must keep reporting `pending` until Express confirms success.

- Payload owns only `cms.admin_users`, `cms.blog_posts`, pages, FAQ, and its internal tables.
- Operations data is read live through `/api/admin/overview` and `/api/admin/resources/*` without exposing password hashes, tokens, OAuth identifiers, embeddings, or cache payloads.
- `superadmin` alone manages admin accounts/roles and reads the audit log. `admin`, `content-manager`, and `moderator` have section-specific access.
- PostHog ingestion is consent-first and browser-only. The Payload dashboard queries PostHog server-side with `POSTHOG_PROJECT_ID`, `POSTHOG_PERSONAL_API_KEY`, and `POSTHOG_APP_HOST`; never expose the personal key as `NEXT_PUBLIC_*`.
- Directus is not an active application dependency. Keep its database schema/volume for rollback until a separate deletion decision.

Primary files: `client/src/admin/*`, `client/src/app/api/admin/*`, `client/src/payload/*`, and `docs/admin-payload-deployment.md`.

## Auth and Session Contract

Two layers cooperate:

- Auth.js handles Google OAuth callback/session bridge.
- Express issues application access/refresh tokens and owns users, password auth, email codes, verification, reset, and account state.
- Next API routes store application tokens in httpOnly cookies and bridge callbacks to Express.
- Zustand mirrors authenticated app user but must not become independent source of truth.

Required invariants:

- Logout revokes/clears Auth.js session, Express refresh token, cookies, and client state. Never reveal another cached account after logout.
- Refresh tokens are consumed/rotated; replay and concurrent reuse fail.
- Empty session is normal and returns null session semantics, not noisy global failure.
- A successful password, email-code, or OAuth token exchange completes client hydration and post-auth navigation immediately. Auth pages must not load profile state or apply a saved profile language during that transition; destination screens load remote profile data. Only an explicit authentication rejection (`401`, `403`, or missing user `404`) may revoke the new session, never a transient network or `5xx` failure.
- Unverified users cannot bypass ownership using re-registration or provider failure.
- Invite/auth redirect must survive login and accept intended trip membership afterward.

Important files:

- `client/src/auth.ts`
- `client/src/app/api/auth/**`
- `client/src/components/SimpleLoginScreen.tsx`
- `client/src/store/authStore.ts`
- `server/src/auth/routes.ts`
- `server/src/auth/jwt.ts`
- `server/src/auth/middleware.ts`

### Google OAuth

Provider exists only when both `AUTH_GOOGLE_ID` and `AUTH_GOOGLE_SECRET` exist. Exact Google Console values required:

- Origins: `http://localhost:3000`, `https://beltripplanner.com`
- Redirects: `http://localhost:3000/api/auth/callback/google`, `https://beltripplanner.com/api/auth/callback/google`

Production `NEXTAUTH_URL` and public app URL must use HTTPS domain, never localhost or raw VPS IP. Local security headers must not upgrade localhost OAuth callbacks to HTTPS.

### Email Verification

Email delivery tries configured providers in this order: SMTP, Resend, then Gmail API. Production may use the existing SMTP/Resend env without Gmail OAuth. Gmail fallback uses server-only `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REFRESH_TOKEN`, `GOOGLE_REDIRECT_URI`, and `GMAIL_SENDER_EMAIL`.

Current verification model:

- Six-digit code and one-click token share 15-minute challenge lifetime.
- Migration `019_email_verification_challenges.sql` stores multiple concurrent challenges.
- Requesting another verification email must not invalidate earlier unexpired email.
- Successful code or link consumes all outstanding challenges for that user, preventing replay.
- Legacy columns remain compatibility fallback for emails issued before migration.
- `PUBLIC_APP_URL` builds email links and must be `https://beltripplanner.com` in production.
- `EMAIL_VERIFICATION_TEMPORARY_BYPASS=false` in normal production. `000000` is not a permanent login mechanism.

Provider secrets must never be exposed to browser bundles or logs. The sender address is only the `From` identity; recipient remains the user-supplied email for registration, login code, password reset, invites, and contact/support notifications. A configured provider failure falls through to the next configured provider and must never enable an auth bypass.

Email regression test must cover overlapping requests:

1. Request A, request B, verify A code: success.
2. Request C, request D, open C link: success.
3. Replay consumed code/link: failure.
4. Expired code/link: explicit expiry error.

## Alesya Product Contract

Tourist POIs stay inside Belarus. Trip may start/end abroad and include foreign pickup/transit. Alesya combines:

1. Current persisted trip context.
2. Canonical RAG/catalog for stable Belarus POIs.
3. Fresh web/Yandex/provider search for volatile hotels, food, fuel, pharmacies, schedules, tickets, prices, availability, and opening hours.
4. Deterministic scope, budget, schedule, source, and action guards.

Canonical flow: localize -> scope -> classify intent -> deterministic command pass -> load trip -> retrieve stable/live data -> budget guard -> scheduler -> answer/widgets -> validate action -> execute -> sync route/calendar/budget/chat.

Critical invariants:

- Budget range `0-1,000,000 BYN`; zero means free/walking options unless user explicitly changes budget.
- No hotel-only filler days, repeated generic restaurants, fake costs, impossible timing, or content after last active route day.
- Hotels/restaurants/services must be route-aware and fresh-source-backed.
- Full route exports use Yandex and all points.
- Car mode offers route/fuel services, not transport booking.
- Cross-border routes may offer flights; domestic Belarus flights hidden by default.
- Route returns home when round-trip settings request it.
- Calendar and route mutations synchronize; invalid chronology or transfer reorder is rejected.
- Group Alesya answers persist server-side and broadcast. Local-only success is forbidden.
- `INTERNAL_AI_USER_ID` must be a UUID. Invalid values fall back to the stable built-in Alesya UUID so production message foreign keys remain valid.
- OpenRouter is the only model API. Chat, classification, route generation, validation, enrichment, and optional embeddings must not fall back to Groq, HCNSEC, direct OpenAI, or another model service. Requests name one exact model and disable OpenRouter model/provider fallbacks.
- Provider failure yields intent-specific clarification/fallback, never generic intro or invented mutation.

Read `ALESYA_GUARDRAILS.md` before touching any related file.

## Data and Migration Rules

- Migrations append only; never edit already-applied migration behavior without compatibility repair.
- Production may contain legacy UUID/text drift. Verify real column types before adding foreign keys.
- Migrations must work from empty schema and current production schema.
- Preserve user data, unrelated guide articles, trip state, and production catalog records during targeted updates.
- Catalog/RAG rebuild may replace only intended `location_catalog`-derived chunks.
- Server startup may keep API alive when non-critical seed/index/photo tasks fail; do not turn optional startup work into full outage.
- After mutation, assert no orphan/duplicate membership, message, expense, route stop, calendar event, or refresh token.

## Required Checks

Run smallest relevant set during iteration, then full affected subsystem before push.

The reproducible local QA foundation is documented in `docs/local-qa-environment.md`. For packages that need API, browser, realtime, migrations, or deterministic providers, use the isolated gate below; it rejects non-local/production-like database targets before connecting and preserves the QA volume on normal shutdown.

```bash
npm run qa:env:up
npm run qa:env:status
npm run qa:fixtures
npm run qa:static
npm run qa:api
npm run qa:e2e
npm run qa:smoke
npm run qa:artifacts:check
npm run qa:env:down
```

```bash
cd client
npm run type-check
npm run check:i18n
npm run test:guest-planner # when public planner/import changes
npm run test:analytics    # when analytics/admin privacy changes
npm run test:alesya       # when Alesya/route/booking changes
npm run build

cd ../server
npm run type-check
npm run test:guest-planner # when public planner/import changes
npm run build

cd ..
npm run qa:static
npm run qa:api            # needs configured isolated QA environment
npm run qa:alesya         # needs provider/service configuration
npm run qa:providers      # provider smoke checks
npm run qa:e2e            # browser matrix when UI/journeys change
```

### Codex Project Tooling

- Project-local execution rules live in `.codex/rules/vandrouka.rules`; do not move them into or
  overwrite a developer's global Codex profile.
- Run `npm run qa:codex-policy` whenever Codex rules change. Set `CODEX_CLI_PATH` only in the local
  shell when the packaged Windows app binary is not directly executable.
- MCP servers are opt-in by task. Do not add PostgreSQL, email, chat, remote-shell, or arbitrary
  web-search MCP access for routine work in this repository.
- Hooks require a separate reviewed change set. They must be deterministic, local-only, fast, and
  must not edit files or hide failures.

Manual minimum for shared behavior:

- Desktop `1440x900`, tablet `1024x768`, mobile `390x844` and `360x800`.
- Chrome plus Safari/Firefox-sensitive auth and layout paths.
- RU and EN; also smoke BE/ZH route rendering.
- Clean session, existing password user, email-code user, Google OAuth user.
- Organizer, member, outsider authorization.
- Two browsers for WebSocket/chat/invite synchronization.
- Provider unavailable/timeout/empty-result behavior.

Zero P0/P1 release gate. Payment checkout remains known unsupported exception until real acquiring integration exists.

## Production Deployment

Production branch: `deploy`. VPS: `87.232.65.200`.

Important topology:

- Git checkout: `/var/www/vandrouka-git`
- Client runtime/build: `/var/www/vandrouka-git/client`
- Server runtime: `/var/www/vandrouka/server`
- Active server env: `/var/www/vandrouka/server/.env.production` in current setup; verify PM2 environment before assuming.
- PM2: `vandrouka-client`, `vandrouka-server`

`deploy.sh` synchronizes server source/migrations/package files into runtime directory, preserves env, runs explicit Payload migrations and the idempotent legacy-blog copy, builds landing/server/client, recreates server PM2 process from runtime `dist/index.js`, checks CSS, and prints logs. Production Payload uses migrations with `push: false`. Do not build only git-tree server then leave runtime process on stale `/var/www/vandrouka/server/dist`.

Before deploy:

- Confirm clean/reviewed commit and latest `origin/deploy`.
- Back up database, uploads, active env, and risky files.
- Do not commit or overwrite production env.
- Run build/type checks.

After deploy:

```bash
pm2 list
pm2 logs vandrouka-client --lines 100 --nostream
pm2 logs vandrouka-server --lines 100 --nostream
nginx -t
curl -I https://beltripplanner.com/
curl -I https://beltripplanner.com/en/auth
curl -fsS https://beltripplanner.com/api/health
sleep 60
pm2 list
```

Check no crash loop, correct commit, current runtime paths, migrations applied, provider readiness, auth callback host, and public routes.

## Recent Integration Ledger

- 2026-07-31 public guest planner: the four localized `/planner` routes now provide an anonymous, session-only Belarus itinerary preview using a bounded public catalog facade and provider-backed OSRM estimates. Public preview never persists rows; routing failure returns a textual degraded state with null metrics. Saving stores an expiring HMAC-signed draft only in `sessionStorage`, sends the user through the existing safe auth redirect, and requires explicit confirmation on `/planner/import`. Server-side catalog, bounds, field, zero-budget, and five-POI validation is repeated during import; the signed draft UUID and transaction advisory lock make retry and concurrent confirmation idempotent. Landing/app headers link to the planner. No migration, onboarding, Alesya, booking, or budget-ledger contract changed.

- 2026-07-31 isolated local QA foundation: `docker-compose.qa.yml` now owns a loopback-only PostgreSQL database with QA-specific name/user/volume; one idempotent command applies Express and Payload migrations, seeds stable semantic fixtures, starts Express/Next/Vite plus recorded SMTP/push/OpenRouter/geocoder services, warms routes, and waits for readiness. Runtime secrets stay in ignored `qa/.runtime`, all real provider credentials are blanked in QA child processes, and production-like database/service URLs fail before connection. Normal shutdown preserves data; `--destroy-data` is required for the bounded QA-volume deletion. Smoke covers two authenticated WebSocket clients, fixtures, email/push/provider contracts, and Belarus coordinates. Artifacts use `<suite>-<UTC>` reports with git/environment/skip metadata and a scanner that inspects text, HAR, and trace ZIP contents. QA-only seams suppress startup RAG/photo network work and the legacy developer account, while anonymous browser checks use an in-memory guest; ordinary development and production are unchanged. Public navigation active-state comparison now strips locale prefixes consistently on server and client, preventing rewrite-induced hydration mismatch without changing routes or APIs.

Current reviewed `origin/deploy`: `64f0b1f`.

- 2026-07-31 project-local Codex safety tooling: `.codex/rules/vandrouka.rules` now forbids the
  documented production deploy/VPS/remote-copy and force-push prefixes, prompts for push/direct
  SQL/migrations/external email checks, and allows the standard local verification commands.
  `npm run qa:codex-policy` verifies the decisions without editing global Codex config. No MCP,
  hook, product runtime, database, migration, provider, or environment contract changed.

- 2026-07-29 onboarding/workspace visual simplification: weather/location controls and the personal Alesya tab are removed from the main dashboard; a localized Alesya section now lives inside each trip. Onboarding budget uses numeric amount/percentage inputs whose total cannot exceed 100%, step 7 keeps visit POIs only and clears legacy food/lodging selections, step 8 centers five transport tiles, and step 9 counts the owner plus selected and emailed participants while enforcing the full four-second completion animation. Route/map markers use blue attractions, orange hotels, red restaurants, and black origin. The trip budget no longer duplicates estimates in a “Possible expenses” card; estimated rows remain in the ledger. Trip navigation is compact and Locations has no route shortcut or horizontal overflow. No migration or endpoint removal.
- 2026-07-29 trip workspace and onboarding repair (partly superseded by the visual simplification above): the personal shell had a dedicated per-user Alesya tab, no trip dropdown/new-trip shortcut, and members leave shared trips instead of attempting owner deletion. Profile overview/security clutter was removed. Onboarding email invites now await real transport delivery, category allocation and totals up to 1,000,000 are supported, and completion keeps its visible staged loader. Route scheduling spreads verified locations across the full selected date range while respecting travel/visit time; calendar reorder persistence uses one bounded batch write and one broadcast. Location catalog supports a server-backed city filter. The booking UI, links, workspace prefetch, and admin reporting surfaces are removed while legacy tables/endpoints remain for compatibility. Payload admin can create/update news and edit allowlisted user/trip fields with audit records.
- 2026-07-29 onboarding step-7 service selection: food and lodging are now explicit per-attraction actions with distinct colors and individual removal. Food is selected from canonical `location_catalog` records; lodging is fetched from named OSM Overpass results through bounded same-origin `POST /api/places/lodging`. New drafts persist only user-selected service stops, never synthetic placeholders or invented prices; legacy drafts without the additive field retain compatibility lookup. Route geometry now keys off semantic coordinates/legs so unrelated parent renders do not restart the map. The AI/provider cost inventory is maintained in `docs/ai-and-onboarding-cost-audit.md`.
- 2026-07-29 auth rejection recovery: protected client requests now join the single in-flight access-token refresh during cold hydration instead of issuing parallel unauthenticated trip/workspace/chat requests. A refresh `401`/`403` clears the persisted application/Auth.js session once and redirects through normal auth state, while refresh network, timeout, malformed-response, and `5xx` failures preserve the session and surface the provider failure rather than misreporting `Unauthorized`. Expected in-flight trip `401` cancellations are not logged as runtime errors.
- 2026-07-29 four-locale public frontend contract: the Next.js application and production Vite landing share `ru`, `be`, `en`, and Simplified Chinese `zh` locale codes, namespaced language storage/cookie, locale-prefixed links, and stable-ID localized editorial/catalog content. An explicit URL locale wins; authenticated profile synchronization happens only after auth navigation, is serialized, and a failed profile PATCH keeps the device selection with a localized warning. Payload admin remains Russian. Application-owned Alesya labels and safe degradation messages are localized without changing its API, provider, scope, action, or persistence rules. Required release checks now include canonical dictionary parity/placeholders, synchronized landing resources/data, 420-attraction translation coverage, and the `ru → be → en → zh` browser persistence flow.
- 2026-07-29 OpenRouter-only Alesya: client and server model calls now use only OpenRouter with the exact default model `google/gemini-3.1-flash-lite`. Requests disable model/provider fallback and require parameter support; embeddings also use the OpenRouter endpoint and key. Groq, HCNSEC, direct OpenAI, and misleading `groq.ts` client naming are removed. OpenRouter failure retains the deterministic non-mutating degradation path; no public API changed.
- 2026-07-29 mixed-route persistence compatibility: append-only migration `028_route_legs_transit_mode.sql` adds internal `transit` to the existing route-leg mode check. The product-level `mixed` transport setting already maps to `transit`; the migration makes fresh route writes and startup backfill consistent without rewriting existing rows.
- 2026-07-29 env secret containment: tracked `client/.env.production` and `server/.env.production` were removed and local/production env exceptions were deleted from gitignore. Only `.env.example` templates may be committed; runtime credentials remain in ignored `.env.local`/external production env files. Any credential previously committed in those files must be rotated because deletion from the current tree does not erase git history.

- 2026-07-15 auth redirect recovery: password, email-code, restored-cookie, and Google token exchanges now mark the client session hydrated and navigate from `/auth` without auth-page profile updates. Saved profile-language synchronization is deferred until after leaving auth/register routes, preventing the i18next/React update loop that kept valid logins on `/auth`. Dashboard initialization does not immediately rotate a newly issued refresh token, and transient `/auth/me` failures no longer revoke a valid session; explicit `401`/`403`/missing-user responses still log out safely.
- 2026-07-15 email auth recovery: transactional email again accepts the production-compatible SMTP-first, Resend-second provider contract, with Gmail API retained as a third fallback. Health reports the first configured provider; delivery falls through safely without enabling the temporary verification code.
- 2026-07-15 verification-schema compatibility: migration `022_email_verification_schema_compat.sql` restores missing legacy verification columns and the challenge table using the live `users.id` type. The migration runner applies this repair first when it detects a pre-migration production `users` table, because replaying historical `001_initial.sql` first can fail on UUID/text foreign-key drift.
- 2026-07-15 user-profile schema compatibility: migration `023_user_profile_schema_compat.sql` restores profile, preference, onboarding, notification, privacy, billing, security, support, and deletion columns required by registration/profile routes when historical migrations were not recorded on production. Like `022`, it runs before legacy history only when `users` already exists.
- 2026-07-15 trip/social schema compatibility: migration `024_trip_social_schema_compat.sql` restores current trip metadata (`note`, currency, workspace/settings/route/creation state), member state, invite-token defaults, and UUID-compatible friendship tables on the pre-migration production schema. Existing legacy `trips.route` data is copied only into empty `route_json`; existing trips and memberships are preserved.
- 2026-07-15 trip-workspace schema compatibility: migration `025_trip_workspace_schema_compat.sql` creates UUID-compatible message, route, budget, booking, calendar, location-selection, read-state, and transport-cache tables when historical workspace migrations never ran. It is additive and lets trip creation seed and planner section loaders operate without rolling back the new trip.
- 2026-07-15 UUID production baseline: migration `026_uuid_production_baseline.sql` creates the remaining UUID-compatible news, task, escort, audit, admin-view, and internal-Alesya surfaces before the migration runner baselines every incompatible historical TEXT migration numbered through `021`, including stale runtime-only filenames left by older deploys. Existing rows are preserved; onboarding `creation_state_json` repairs a mismatched compatibility-default currency before route/budget backfill. Route restoration detects stored photos through `location_catalog_photos`, never a nonexistent catalog column.
- 2026-07-15 calendar ID compatibility: migration `027_calendar_event_id_compat.sql` changes only `calendar_events.id` from UUID to TEXT so deterministic `cal-stop-*`, `cal-leg-*`, `cal-booking-*`, and `local-route-*` identifiers can be synchronized. Existing UUID values are preserved as text; trip and booking foreign keys remain UUID.
- 2026-07-15 Alesya HCNSEC fallback (historical, superseded 2026-07-29): Next AI provider calls temporarily tried OpenRouter, HCNSEC, then Groq. Those fallback credentials and calls are no longer supported by the current OpenRouter-only contract.

- 2026-07-15 unified Payload admin: `/admin` now reads allowlisted live operational data from PostgreSQL, provides role-limited moderation/content actions, full trip drill-down, audit logging, TOTP setup, Gmail-bridged password reset, and consent-qualified PostHog Query API charts. Mirror collections and false subscription/flag metrics are no longer registered. Payload migrations work on empty and legacy pushed schemas; the original `public.blog_posts` rows and Directus schema/volume remain preserved for rollback. Catalog admin mutations validate Belarus bounds and trigger an explicit RAG refresh with visible degraded status.
- 2026-07-15 Payload production compatibility: administrative task reads use `public.admin_trip_tasks`, created by migration `021_admin_legacy_tasks_compat.sql` over either legacy `trip_tasks` or current `tasks`. Production preflight must also verify the application role owns or has explicit read/update privileges on DBA-created `escort_requests`; never solve that drift with a privileged runtime database URL.
- 2026-07-15 Payload Nginx routing: `/admin` pages and Payload APIs have different paths. Route `/api/admin-users`, `/api/blog-posts`, `/api/faq-items`, `/api/payload-preferences`, and `/api/payload-locked-documents` to Next before the generic Express `/api/` location. A rendered reset form is not sufficient verification: probe the public reset/login endpoint and reject an Express `404`.
- `9ba34ed` landing visual update: the marketing hero is video-only with a shorter mobile height, typography is normalized to non-italic/lighter weights, horizontal overflow is clipped, and `VITE_PLATFORM_URL` remains a supported fallback for localized auth routing.

- Trip budget layout: `TripBudgetView` desktop total card must use `align-self: start`; do not restore the removed “Possible expenses” card. Estimated route, lodging, food, transport, and reserve rows belong in the main ledger.
- Trip-card imagery: personal-session cards are information-only and must not render POI images or a carousel. Profile recent-trip cards may use only images from places included in that trip; never use generic/category/random travel-image fallback and show a neutral placeholder when no place image exists.
- Profile language: the profile overview exposes the shared RU/EN/BE/ZH language switcher. A change must update i18n immediately, persist the locale cookie/local storage and authenticated profile preference, and keep the user on the localized version of the current route.
- Catalog category filters: `location_catalog.category` stores normalized app groups (`culture`, `food`, `nature`, `entertainment`). `CATEGORY_GROUPS` in `server/src/trips/routes/locations.ts` must include those values as well as legacy raw source categories; otherwise Food, Culture, and Entertainment return zero results while Nature still works.

- `66de77d` Alesya route actions: deterministic execution, route filler limits, widget actions, budget sync safeguards.
- `58d7bd6` Alesya edge prompts: stronger chat/onboarding handling and simplified widget behavior.
- `375ef66` trip workspace/UI merge: removed notes subsystem, changed route sections/auth/profile/landing dependencies. Review ownership carefully around deleted notes code.
- `ef12cfe` budget/summary merge: expanded budget UI, trip summary, localization, calendar/budget calculations.
- `bf93001` auth restoration: email providers, one-click tokens, service-worker offline correction, migration repairs.
- `aec2196` unverified-account protection: no credential replacement through re-registration; fallback only after valid password.
- `c76467f` Alesya safety + landing redesign: policy layer, route-aware services, no mock cards, budget/filler guards, adversarial tests, monochrome landing.
- `1772640` landing auth routing: local versus production platform URL handling.
- `8ef20b1` release hardening: refresh replay prevention, security headers, QA commands, provider degradation, cross-border station resolution.
- `43e4287` browser/email/profile repair: same-origin browser traffic, email readiness, simplified profile navigation.
- `9731fc5` OAuth callback pinning: exact canonical callback and provider QA.
- `4c7caf0` dual-session logout/session safety: coordinated Auth.js and Express token revocation.
- `4bd3af5` OAuth finalization: server-side application-token exchange after Auth.js callback.
- `9276d60` historical mail transport work: earlier mailbox support and transport test command.
- `a159e1f` temporary email bypass: emergency feature only; superseded operationally and must remain disabled.
- `68d069e` deploy runtime correction: deploy script rebuilds/restarts current server runtime, not stale tree.
- `f0fde97` proxy rewrite correction: preserve external HTTPS while Next runs internal HTTP.
- `3e85ec0` safe email delivery: configured provider delivery, no login-code backdoor.
- `2e38195` local OAuth correction: production-only insecure-request upgrade headers.
- `a14b809` historical restricted-key readiness: send-capable restricted keys no longer falsely rejected.
- `81262ba` concurrent email challenges: unexpired codes/links survive later requests and become one-time after successful verification.
- 2026-07-14 Gmail API email delivery: server transactional email gained `googleapis` Gmail API with an OAuth 2.0 refresh token and server-only env. The later compatibility repair retained Gmail as a fallback while restoring SMTP/Resend support required by the active production configuration.
- 2026-07-14 landing restoration: restored landing source visuals from immediately before `c76467f` (original blue accents, hero copy/CTA, journal title, typography). Preserved later platform/auth URL routing from `1772640` and dependency/security changes from `8ef20b1`; do not revert those when changing landing design.

When new commits land, inspect diff and append meaningful behavior here. Do not copy commit subjects without explaining changed invariant or ownership impact.

## Known Risks and Follow-Up

- Email delivery to arbitrary users depends on at least one valid configured SMTP, Resend, or Gmail API transport and a sender identity accepted by that provider.
- Google OAuth depends on exact production callback plus matching client ID/secret in active Next runtime env.
- OpenRouter quota, selected-model availability, or provider failure reduces generative quality immediately because no secondary model service is permitted. Deterministic safe fallback must still answer without mutation claims.
- Some catalog source images return upstream `404`; UI must collapse missing image area rather than show gray placeholder.
- Historical PM2 restart counts may be high; judge crash loop by PID/uptime/restart growth after deploy.
- Landing bundle currently warns about large Vite chunk; performance follow-up, not correctness blocker.
- Existing worktree may contain uncommitted profile/trip-card UI work. Never absorb it into unrelated auth/Alesya commits.

## Mandatory Documentation Protocol

Every agent must:

1. Read this file before edits.
2. Check relevant invariant docs before changing shared behavior.
3. Update this file in same commit when adding/removing:
   - endpoints, routes, migrations, providers, env names;
   - auth/session/email behavior;
   - Alesya/RAG/action/scheduling/budget behavior;
   - deployment/runtime topology;
   - required tests, known risks, or ownership boundaries.
4. Update `ALESYA_GUARDRAILS.md` for every Alesya-related contract change.
5. Add commit to Recent Integration Ledger with behavior and compatibility impact.
6. Re-read docs after conflict resolution. A clean merge can still reintroduce old bugs.
7. Refuse a shortcut that violates documented invariant; explain conflict and implement compatible path.

If documentation disagrees with tested code, stop, investigate, fix discrepancy, and update both. Never silently preserve stale instructions.
