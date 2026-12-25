# Vandrouka Agent Operating Guide

Canonical instructions for Codex and other coding agents working in this repository. Read before inspecting or changing code. Update this file in the same commit whenever architecture, behavior, deployment, migrations, provider contracts, or required tests change.

## Start Every Task Here

1. Run `git status --short --branch` and preserve unrelated local changes.
2. Run `git fetch origin` and compare `HEAD...origin/deploy` before editing.
3. Read the contract of the subsystem you touch (index: `docs/README.md`):
   - Alesya, routes, RAG, booking, chat: `docs/ALESYA_GUARDRAILS.md`, `docs/contracts/alesya.md`
   - Trips, groups, sharing, guest planner, transport: `docs/contracts/trips.md`
   - Catalog, photos, events: `docs/contracts/catalog-and-events.md`
   - Admin panel and CMS: `docs/contracts/admin-and-cms.md`
   - Languages, e-mails, PDF: `docs/contracts/localization.md`
   - Tariffs and payment: `docs/contracts/billing.md`
   - Product decisions that must not be undone: `docs/contracts/product-decisions.md`
   - Tests and release checks: `docs/testing.md`
4. Inspect implementation before assuming a document is current.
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

- `client/`: Next.js 15 App Router, Auth.js bridge, dashboard, onboarding, trip workspace, Alesya UI/RAG, Payload routes.
- `server/`: Express 5 API, PostgreSQL, migrations, catalog/RAG, transactional email, WebSocket chat, trip synchronization.
  - `src/app.ts` builds the application (all routes), `src/index.ts` is the web process, `src/worker.ts` is the background process.
- `qa/`: isolated QA stack, API, browser, database and load tests, release gate.
- `docs/`: instructions and contracts. `docs/README.md` is the index. Do not add notes, patch folders or change lists to the root.
- `server/migrations/`: append-only production migrations.

Expected services:

- Next.js: `127.0.0.1:3000`
- Express: `0.0.0.0:4000`
- PostgreSQL: `127.0.0.1:5432` in production
- Nginx: public `80/443`
- OTP: `127.0.0.1:8080` when transport routing enabled

### Web process and background worker

- The web process checks e-mail settings, waits until the schema is current (`waitForSchema`), then listens. It never migrates, seeds, indexes or downloads.
- It starts `worker` as a supervised child process and restarts it with a growing delay. The worker holds a PostgreSQL advisory lock, so with several web processes only one worker is active. It applies migrations, seeds the catalog, syncs photos and the knowledge index, downloads exchange rates and sends reminders (`src/background/tasks.ts`).
- `BACKGROUND_WORKER=external` stops the web process from starting it; run `npm run start:worker` under a process manager instead. `npm run db:prepare` migrates and seeds once and exits.
- A worker failure must never stop the web process. `/api/health` describes the web process only.

### Errors

- Route handlers may be async and may throw: Express 5 passes the rejection to the single handler in `src/lib/httpErrors.ts`. Do not add per-route `try/catch` only to answer 500.
- Invalid input (Zod, malformed URL or JSON, a value PostgreSQL cannot parse) answers 4xx. Everything else answers 500 without internal details in production.
- WebSocket messages, timers and other work outside a request must catch their own errors.

Public app: `https://beltripplanner.com`.

Routing layers:

- Browser Next APIs: `/api/*`
- Express proxy: `/remote-api/*` where used by client
- Express direct API internally: `http://127.0.0.1:4000/api/*`
- WebSocket: `/ws`
- Locales: `/ru`, `/en`, `/be`, `/zh`; middleware rewrites must preserve public scheme/host behind Nginx.

## Client Code Layout

- Interface texts: `src/i18n/messages.ts` maps a language and a namespace to its own chunk, `config.ts` loads and caches it, `withMessages.tsx` holds a component back until its texts are there. A page downloads one language only. Never import a `locales/*/*.json` file directly from a component. `translation` holds the interface, `events` and `articles` hold editorial texts and load with the component wrapped in `withMessages("events", ...)`.
- `landing/data/eventsData.ts` holds the 179 source events, `landing/data/researchedEvents.ts` adds the long research texts. Browser code imports the first; only event details and server code import the second.
- The map (Leaflet), the route editor, the calendar, the chat and the PDF/Excel export load on demand with `next/dynamic` or `import()`. Do not import them statically from a page or from a shared component.
- Places come from the API. The client holds no place catalog: `lib/placeDirectory.ts` answers known places from what the page has already loaded, and `GET /api/locations/catalog/legacy?ids=` returns the old card texts from table `legacy_attractions` (migration `100`) for trips that still refer to old ids.
- Large screens are split into data, logic and view. The entry file composes them: `store/tripsStore.ts` with `store/trips/*`, `trip-workspace/TripRouteView.tsx` with `trip-workspace/route/*`, `trip-workspace/TripCalendarView.tsx` with `trip-workspace/calendar/*`, `GroupChat.tsx` with `components/chat/*`. Put new behaviour in the matching hook or view file, not in the entry file.
- `npm run qa:bundle` fails when the first load of a page grows over its budget.

## Ownership Boundaries

The longer contracts are in `docs/contracts/`. They have the same force as this file.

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

### Public Platform Navigation

The localized public application shell uses BELTRIP branding. Its desktop/mobile primary navigation order is: About the platform, free route planner, tourist catalog, public events calendar, tariffs. FAQ and Contacts live in the footer rather than the primary header. Public navigation exposes exactly one Account entry (auth for signed-out users, dashboard for signed-in users) and a four-language selector for `ru/en/be/zh`. Keep `/events` as the public events calendar; trip-workspace calendar/schedule is a separate authenticated feature.

Primary files: `client/src/components/PublicLayout.tsx`, `client/src/components/PublicLayout.module.scss`, `client/src/i18n/locales/*/translation.json`, and `client/public/beltrip-logo.webp`.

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
- Unverified users cannot bypass ownership using re-registration or provider failure. Registering again with an unconfirmed address changes nothing in the account: the new name and password wait in `email_verification_challenges` and are applied when that very code or link is confirmed. Registration and login 403 answers carry `registrationId`, which the client sends back with the code.
- Login answers `INVALID_CREDENTIALS` for an unknown address and for a wrong password alike. `verification-code` answers `ok` for an unknown address.
- An account accepts at most 10 wrong six-digit codes per hour from all addresses together, then answers 429 `VERIFICATION_ATTEMPTS_EXCEEDED`.
- Invite/auth redirect must survive login and accept intended trip membership afterward.
- Opening localized `/register` with a valid existing non-guest session must not silently enter/redirect as if a new registration occurred. Show the current account and explicit choices to continue to that account or log out and start a new registration; the latter must clear the old local/cookie/Auth.js/Express session before the new account flow owns identity.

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
- `PUBLIC_APP_URL` builds every email link (`server/src/lib/publicUrl.ts`) and must be `https://beltripplanner.com` in production. Never build a link from `Origin`, `Host` or a request field.
- `EMAIL_VERIFICATION_TEMPORARY_BYPASS=false` in normal production. `000000` is not a permanent login mechanism.

Provider secrets must never be exposed to browser bundles or logs. The sender address is only the `From` identity; recipient remains the user-supplied email for registration, login code, password reset, invites, and contact/support notifications. A configured provider failure falls through to the next configured provider and must never enable an auth bypass.

Email regression test must cover overlapping requests:

1. Request A, request B, verify A code: success.
2. Request C, request D, open C link: success.
3. Replay consumed code/link: failure.
4. Expired code/link: explicit expiry error.

## Auth Rate Limit Contract

- Auth limits live in `server/src/auth/rateLimit.ts`: 20 attempts per address and account and 100 per address in 15 minutes, in the memory of one Express process.
- Every Next route that calls a limited `/api/auth/*` endpoint must add `clientIpHeaders(req)` from `client/src/lib/backendClientIp.ts`. The visitor address is signed with `SERVICE_TOKEN`, which must match in client and server.
- Nginx must overwrite `X-Real-IP` with `$remote_addr` for requests to Next. Never read the first `X-Forwarded-For` entry: the browser can set it.
- On routes that act on the signed-in user, `optionalAuth` runs before the limiter.
- `QA_AUTH_ATTEMPTS` raises the limits for browser suites and works only with `APP_ENV=qa`.

## Trip Consistency

- A change that touches more than one of booking, budget, route, selections and calendar runs in one `runInTransaction` that starts with `lockTrip(client, tripId)`. Inside it `query`, `queryOne` and `execute` use the same connection, so helpers need no client argument. A nested call is a savepoint.
- `trips.route_json` is shared: read it with `FOR UPDATE` in the transaction that writes it.
- Broadcast over WebSocket and call external providers only outside the transaction.
- An entry-fee expense id contains the trip (`route-fee-<trip>-<place>`). Older rows keep `route-fee-<place>`; look them up by trip and source.
- Exchange rates have one source, `server/src/lib/currency.ts`: the worker stores them in `currency_rates`, the API reads that table, the browser takes `GET /api/currency-rates`. Record `conversionStamp()` next to a converted amount. A new rate alone never rewrites an existing expense.

## Data and Migration Rules

- Migrations append only; never edit already-applied migration behavior without compatibility repair.
- Production may contain legacy UUID/text drift. Verify real column types before adding foreign keys.
- Migrations must work from empty schema and current production schema.
- Preserve user data, unrelated guide articles, trip state, and production catalog records during targeted updates.
- Catalog/RAG rebuild may replace only intended `location_catalog`-derived chunks.
- Every foreign key column needs an index in the migration that adds it.
- Database migrations are a critical startup gate: the API must not listen against a partially migrated schema. Non-critical seed/index/photo tasks may fail without turning the API into a full outage.
- After mutation, assert no orphan/duplicate membership, message, expense, route stop, calendar event, or refresh token.

## Required Checks

`docs/testing.md` lists every suite and the isolated QA stack (`docs/local-qa-environment.md`). Run the smallest relevant set while you iterate, then the whole affected subsystem before a push.

```bash
npm run qa:gate                    # facts about the release, offline
npm --prefix server run type-check
npm --prefix server test           # contracts without a database
npm --prefix client run type-check
npm --prefix client run lint
npm --prefix client test           # texts, Alesya, planner, events, trip list, transport
npm run qa:env:up -- --production  # isolated stack from the builds
npm run qa:bundle                  # first-load budget
npm run qa:db                      # migrations from nothing, transactions, accounts, limits
npm run qa:api
npm run qa:e2e -- --project=chromium-1440
npm run qa:env:down
```

- `.github/workflows/checks.yml` runs all of this for every branch and pull request. Do not merge a red run.
- Test behaviour, not wording: a test starts the code or the platform. Do not add scripts that search the sources for strings.
- A new rule, endpoint or migration comes with a test in one of these suites.
- `npm run qa:alesya` and `npm run qa:providers` need real provider keys and run only on request.

### Codex Project Tooling

- Project-local execution rules live in `.codex/rules/vandrouka.rules`; do not move them into or
  overwrite a developer's global Codex profile.
- Run `npm run qa:codex-policy` whenever Codex rules change. Set `CODEX_CLI_PATH` only in the local
  shell when the packaged Windows app binary is not directly executable.
- Run `npm run qa:tz-prompts` whenever `AGENTS.md` or `docs/tz-remediation-prompts/**` changes.
  Keep root instructions below 32 KiB; move history/task detail to referenced docs.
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

Every push to `deploy` releases to production through `.github/workflows/deploy.yml`, `POST /remote-api/deploy` and the runner on the server. The runner builds the commit beside the running version, starts `node qa/run-production-static.mjs`, takes a dump, migrates, switches and rolls back on failure. Files that the runner uses (`deploy.sh`, the release gate, the npm scripts named in it) must keep working offline and keep their names; the runner is one release older than the code it releases.

Read `docs/production-deployment-runbook.md` only for an explicitly authorized deploy/release task. Never deploy, access the VPS, or run production migrations from routine development work.

## Known Risks and Follow-Up

- Email delivery to arbitrary users depends on at least one valid configured SMTP, Resend, or Gmail API transport and a sender identity accepted by that provider.
- Google OAuth depends on exact production callback plus matching client ID/secret in active Next runtime env.
- OpenRouter quota, selected-model availability, or provider failure reduces generative quality immediately because no secondary model service is permitted. Deterministic safe fallback must still answer without mutation claims.
- Some catalog source images return upstream `404`; UI must collapse missing image area rather than show gray placeholder.
- Historical PM2 restart counts may be high; judge crash loop by PID/uptime/restart growth after deploy.
- Existing worktree may contain uncommitted profile/trip-card UI work. Never absorb it into unrelated auth/Alesya commits.

## Mandatory Documentation Protocol

Every agent must:

1. Read this file before edits.
2. Check relevant invariant docs before changing shared behavior.
3. Update this file or its referenced contract in same commit when adding/removing:
   - endpoints, routes, migrations, providers, env names;
   - auth/session/email behavior;
   - Alesya/RAG/action/scheduling/budget behavior;
   - deployment/runtime topology;
   - required tests, known risks, or ownership boundaries.
4. Update `docs/ALESYA_GUARDRAILS.md` for every Alesya-related contract change.
5. Append behavior and compatibility impact to `docs/integration-ledger.md`.
6. Re-read docs after conflict resolution. A clean merge can still reintroduce old bugs.
7. Refuse a shortcut that violates documented invariant; explain conflict and implement compatible path.

If documentation disagrees with tested code, stop, investigate, fix discrepancy, and update both. Never silently preserve stale instructions.
