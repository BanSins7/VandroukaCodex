# Integration ledger

Historical merge context. Active rules live in `AGENTS.md`; Alesya rules live in `docs/ALESYA_GUARDRAILS.md`. Inspect code before relying on an old entry.

## 2026-08-17 — Push-to-deploy webhook

- Added `.github/workflows/deploy.yml`: triggers on push to `deploy` (and `workflow_dispatch`); `concurrency: production-deploy` with `cancel-in-progress: false` so queued deploys run in order. Workflow POSTs `{"ref","repo","branch":"deploy"}` to `VANDROUKA_DEPLOY_URL` with `Authorization: Bearer VANDROUKA_DEPLOY_TOKEN`, waits 90 s, then polls `${VANDROUKA_PUBLIC_URL}/api/health` up to 24 × 10 s; fetches `/api/deploy/log` on failure for diagnostics. No migration required.
- Added `server/src/routes/deploy.ts`: bearer-token-gated `POST /api/deploy`, `GET /api/deploy/log`, `GET /api/deploy/status`. Refuses branches other than `deploy` (HTTP 400 `DEPLOY_BRANCH_REFUSED`), refuses concurrent deploys (HTTP 409 `DEPLOY_IN_PROGRESS`), returns HTTP 503 `DEPLOY_NOT_CONFIGURED` when `DEPLOY_SECRET` is unset. Endpoint spawns `bash $DEPLOY_SCRIPT_PATH` from `DEPLOY_DIR` (defaults `/var/www/vandrouka-git` + `/var/www/vandrouka-git/deploy.sh`) logging to `/tmp/vandrouka-deploy.log`; the deploy script (unchanged) restarts the Express PM2 process, so the new build serves the post-deploy health check. The endpoint mounts on `/api` so paths are `/api/deploy`, `/api/deploy/log`, `/api/deploy/status`.
- New env vars read by the server: `DEPLOY_SECRET` (required for webhook; missing writes a warning and refuses all POSTs), `DEPLOY_DIR`, `DEPLOY_SCRIPT_PATH`, `DEPLOY_LOG_PATH`, `DEPLOY_TIMEOUT_MS`. All optional except `DEPLOY_SECRET`.
- Existing `deploy.sh` is reused unchanged — the webhook only invokes it. Manual SSH fallback (`./deploy.sh`) continues to work.
- `DEPLOYMENT.md` rewritten: explains the auto-deploy pipeline, adds one-time setup steps (VPS env + three GitHub Actions secrets `VANDROUKA_DEPLOY_URL`/`VANDROUKA_DEPLOY_TOKEN`/`VANDROUKA_PUBLIC_URL`), `DEPLOY_SECRET` rotation procedure, manual fallbacks, and observability endpoints.
- `AGENTS.md` Production Deployment section updated with the new contract.
- Behavior compatibility: server type-checks clean; no database migration; no public API change; `/api/health` and existing routes unchanged. The new endpoints are unprotected by JWT auth (intentional — they sit beside `/api/health` and gate on bearer `DEPLOY_SECRET` instead).

## 2026-08-13 — Local login schema compatibility

- Append-only migration `041_group_invite_responded_by_compat.sql` restores the nullable `trip_group_invites.responded_by` foreign key on partial legacy/local schemas. This prevents the first authenticated trip-list request from crashing the API after a successful login.
- No auth payload, invitation behavior, endpoint, provider, or user data is changed.

## 2026-08-12 — Trip workspace UI repair

- Onboarding route deletion no longer loops participant visibility state, and nullable catalog ratings are omitted instead of formatted as numbers. Empty onboarding descriptions stay empty.
- Budget categories now extend the page vertically without an internal scrollbar; the estimated-allocation editor was removed. Participant departure planning is no longer rendered in the route workspace.
- Alesya is the third desktop trip navigation tile. Its dedicated page is full-height conversation-only, answers ordinary questions, uses trip context when relevant, clarifies ambiguous mutations, and can add up to four explicitly named catalog points. It no longer renders quick prompts, source blocks, restaurant-pick cards, or the transient connection pill. Retrieval and source validation remain internal; APIs and persisted trip data stay compatible.
- Route workspace service placeholders are localized at render time for `ru|be|en|zh`, including previously persisted English placeholders. Empty calendar days use a native add-event button. Bus/transit legs use road-aligned geometry while train-only gaps remain semantic connectors without a global road-error banner.

Current reviewed `origin/deploy`: `64f0b1f`.

## 2026-08-01 activity attribution and participant budgets

- Migration `037` adds stable activity selection IDs, immutable author/time/source, revisioned scheduling/assignment fields, and removal-preserving audit without recreating retained selections. Explicit selection commands validate active published Belarus catalog rows and synchronize route/calendar/budget after commit.
- Migration `038` adds canonical per-membership expense allocations, revision/audit, normalized BYN and source/freshness metadata. Server minor-unit arithmetic guarantees allocation totals equal each expense; currency conversion corrects rounding deterministically.
- Organizers receive participant/category breakdowns, members receive their own totals without other participants' allocation detail, curators receive read-only summary, and outsiders remain denied. Stable activity/transport source keys make generated estimates idempotent. The UI exposes no payment-looking action.
- Existing trips, location bulk writes, basic expense payloads, package-09 access rules, and package-11 nullable transport projection remain compatible.

## 2026-07-31

- Groups/invitations/curators: append-only migrations `031` and `032` preserve memberships, legacy invites, and messages while adding one-owner-organizer enforcement, active/closed/archived state, canonical SHA-256-token invitation lifecycle, atomic eight-slot reservations, time-bounded curator assignments, persisted chat author roles, audit, and admin capacity reporting. The raw-token join-by-trip-id path is disabled. Organizer/member/curator capabilities are centralized; curators see only active assignments, have read plus attributed chat-advice scope, and are disconnected on revocation. Closed/archived history is read-only and restorable by the organizer.
- Catalog nullable-rating compatibility: append-only migration `036` removes the legacy `location_catalog.rating NOT NULL` constraint left by pre-rights schemas, allowing unknown ratings to remain null without inventing a value. Database migrations are now a critical server-startup gate, so a failed compatibility migration prevents the API from serving a partially migrated schema and surfacing late onboarding/workspace 500 errors.
- TZ prompt system (`68320b0` design): root instructions stay below 32 KiB; production/history moved to opt-in docs; package prompts contain only task-local scope/invariants/focused checks; completed packages 03/04 are regression contracts. `npm run qa:tz-prompts` guards critical markers, stale paths, code fences and size budgets. No product runtime, API, database, migration, provider or deployment behavior changed.
- Public guest planner (`15fbf4a`): localized `/planner` preview and authenticated `/planner/import`; anonymous preview persists no rows. Canonical Belarus POIs, five-place limit, OSRM-only metrics, honest null-metric degradation, HMAC draft, explicit import confirmation, and advisory-lock idempotency. No migration or onboarding/Alesya/booking/budget-ledger change.
- Isolated local QA (`bc8ee5e`): loopback PostgreSQL QA volume, deterministic fixtures and fake SMTP/push/OpenRouter/geocoder, safe environment guard, service readiness, two-client WebSocket smoke, sanitized artifacts, preserved volume by default, and `--destroy-data` for bounded deletion. The OpenRouter-compatible fake uses an `APP_ENV=qa` loopback-only URL override and a non-secret fixture token; production/development retain the official endpoint. Public active-route comparison strips locale prefixes consistently.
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
# 2026-08-01 — Participant transport and shared-map compatibility

- Added append-only migration `033_participant_transport_routes.sql` plus compatibility repair `034_participant_membership_id_insert_compat.sql`. Existing trip/member/route/calendar/budget rows are preserved; accepted memberships receive stable derived IDs, every legacy/current insert path receives one automatically, and one participant plan references each current membership with cascade removal.
- Added authenticated `GET /api/trips/:tripId/participant-transport`, verified-place lookup, and revisioned member-plan `PUT`. Members mutate only themselves, organizers may coordinate accepted member plans, curators read only, closed/archived groups reject writes, and stale revisions return `409`.
- Foreign origin/return/transit is accepted only after server geocoding. Participant destination is resolved from a persisted Belarus tourist route stop. Domestic Belarus flight input is rejected and car produces navigation-only actions.
- Provider evidence stores source/fetched/expiry/status and nullable estimates. Provider timeout or empty schedules yield unavailable textual legs and dotted semantic connectors; no false road geometry, ticket price, availability, or booking action is emitted.
- Shared map keeps existing semantic POI colors and adds participant layers with persisted distinct colors, pattern/width/number differentiation, toggles, text alternative, responsive bottom controls, and Yandex export points. A read-only nullable transport-cost projection is exposed for package 12 without changing the ledger.
# 2026-08-13 — Alesya validated geocoding fallback and trip workspace polish

- Named route additions prefer the canonical published catalog/RAG result. A catalog miss now calls the existing Belarus-restricted Express geocoder and creates an action only from a validated hit; no model-generated coordinates are trusted.
- The dedicated trip assistant includes recent turns, enabling unambiguous “yes/add it” follow-ups. User-facing replies remove repeated introductions, malformed Markdown, and internal action errors.
- The dedicated assistant gained one localized personal-guide heading. Locations header controls no longer overflow, the trip picker is visually raised, and budget participant/expense previews use full-width rows with a centered title and bottom metadata/amount alignment.
- Compatibility: append-only migration `040_catalog_source_reference_compat.sql` restores two nullable catalog provenance columns on partial legacy/local schemas; no endpoint, provider, environment name, or persisted payload shape changed.
# 2026-08-13 — Onboarding draft and invitation recovery

- Onboarding now verifies a restored draft ID before reuse and replaces a missing draft once, preventing a shared `Trip not found` failure across autosave, link invitations, email invitations, and completion.
- Step 7 exposes a localized create-later action that persists an empty route, removes stored route rows, and retains only the creation-state departure point; the workspace renders that origin even with zero route stops.
- Trip invitation delivery is marked successful only after the configured email transport confirms delivery. No endpoint or database schema changed.

# 2026-08-15 — Trip event reminders

- Added append-only migration `043_trip_event_reminders.sql`: calendar events gain nullable `start_time`, legacy HH:mm lines are backfilled, and `user_notifications` persists unread reminder delivery without UUID/TEXT foreign-key assumptions.
- Route-derived and manually created calendar events now persist normalized HH:mm values. The reminder scheduler checks timed events once per minute and creates idempotent 24-hour and 1-hour reminders in `Europe/Minsk` by default; closed/archived trips and users with `tripReminders=false` are skipped.
- Reminder notifications are visible from the existing notification center and personal dashboard, retain read/delete state through `/api/notifications`, and optionally send email when the user has email notifications enabled. Email failure never removes the in-app reminder.
- `npm run test:trip-reminders` is a DB integration check that verifies 24h/1h delivery, deduplication, persistence, and opt-out behavior without sending external email.

# 2026-08-15 — Belarus.travel canonical catalog import

- Added append-only migration `044_belarus_travel_catalog_import.sql` for source price details, contact fields, source rubric tags, and source-URL indexes without deleting or replacing existing catalog rows.
- Added a robots-aware, sitemap-first Belarus.travel landmark crawler/importer. It parses title/description/address/locality/region/coordinates, source rubrics, current source-backed price details, hours, explicit duration, contacts, and primary image provenance. Missing coordinates are resolved only through the Belarus-restricted Nominatim fallback; unresolved points are reported and skipped rather than receiving fake coordinates.
- Import is idempotent by normalized source URL then normalized name/locality/proximity, preserves human-moderated rows, and source-backed rows are protected from the startup canonical seed so imported facts survive restarts. It publishes only stable attraction/food records and keeps accommodation pages report-only because lodging remains live-provider owned. Group-only/package prices are retained as source price details but are not written to per-person `entry_fee`, preventing them from corrupting trip budget estimates. Source material publication is gated by the current portal reuse notice; photos additionally flow through the existing SSRF-bounded WebP rights importer.
- Public catalog API now exposes address, price details, contacts, and source tags. Public `/catalog`, authenticated “Интересные места”, and guest planner expose active Belarus.travel source links; guest planner also renders approved stored catalog photos. Imported rows are marked `rag_status=pending`; `npm run rag:index` makes the new source-backed facts available to Alesya.
- Required checks: `npm run test:belarus-travel-parser`, root `npm run qa:belarus-travel`, server build, client `check:i18n`, and client production build. Full run/report procedure is documented in `docs/belarus-travel-import.md`.


## 2026-08-15 — Belarus.travel one-shot catalog preflight hardening

- The manual Belarus.travel ETL remains one-shot/offline-only: runtime, PM2, cron, startup, and request paths must never trigger source scraping.
- `test:belarus-travel-ready` now probes the same 20-card live sample for real source-photo download + SSRF/size validation + Sharp/WebP normalization before the geocode gate. Source-specific broken/missing photos are reported; the separate live probe remains the hard photo-pipeline check.
- Geo coverage now has a 75% hard minimum for ordinary attraction cards. If the 20-card preflight is below 75%, the full scrape does not start. The full snapshot independently records/enforces the same 75% minimum and must not be imported if it fails.
- Geoapify POI fallback uses the compact source POI name (including quoted names) rather than long editorial suffixes. Missing rural locality can be recovered from explicit source prose such as “возле деревни …”. Title-locality hints reject same-name geocoder drift into a different locality.
- Snapshot reports include attraction coverage and photo download quality metrics. PostgreSQL remains untouched until a reviewed snapshot is explicitly imported later.

# 2026-08-16 — Alesya strict-TZ semantic guide contract

- Alesya's group-chat and customer-requested dedicated trip-guide surfaces now share one Belarus-travel scope. The dedicated section no longer has a special general-question exception.
- The active path is informational only: legacy route/date/budget/transport action parsing/execution and live hotel/restaurant/cafe/fuel/pharmacy widget routing are detached from the strict Alesya entrypoints. Mutation requests may be discussed but never applied.
- Requests use a two-pass model flow. Pass 1 semantically analyzes the entire message plus recent dialogue and fresh trip context, supports multiple intents/reference resolution, and emits a semantic retrieval query; Pass 2 receives the original message, analyzer JSON, fresh route/calendar/current-city context, and retrieved facts to compose the answer.
- Express exposes a service-authenticated trip-context snapshot containing the actual persisted calendar schedule and a current city resolved only from the requesting user's shared live location. Unknown city is never inferred from departure/destination.
- Canonical RAG/catalog remains first. Web search remains enabled only as a weak/absent-grounding fallback and cannot create new canonical POI recommendations. Strict Alesya retrieval disables live transport-provider enrichment; platform live-service endpoints remain compatible for non-Alesya consumers.
- No database migration or persisted payload migration is required. Group-chat replies retain normal persistence/broadcast behavior.

# 2026-08-17 — Group/individual participant isolation and auth errors

- The persisted trip mode remains the canonical individual/group discriminator (`solo` / `group`). Selecting the friends/group onboarding path now writes `workspace_mode=group` even before an invitation is sent. A trip with another accepted member or a non-expired pending invitation cannot be switched back to `solo`. Existing group invite capacity remains eight accepted+reserved participants.
- Participant activity choices keep the shared route representation but preserve membership ownership. Ordinary members may add/change only their own membership assignment, may not bulk-replace or reorder the group's canonical selection set, cannot change shared day/time/status metadata, and cannot delete a selection owned by another participant. Route UI removal removes only the current participant assignment when a location is shared. Empty onboarding-route materialization is organizer-only so a member opening an unmaterialized trip cannot rebuild the group's canonical route.
- Budget allocations remain stable-membership rows with exact server-side arithmetic. Verified catalog `entry_fee` is interpreted as a per-person ticket price: the generated expense total is price × selected participants so equal allocations retain one full ticket price per selector. When generated route or participant-transport estimates change, stale `budget_expense_allocations` rows are deleted and rebuilt on the next budget load. Route/calendar enhancement counts use the actual `trip.members.length` without adding the organizer twice.
- Existing group payment modes are unchanged and verified: `organizer` (organizer covers the group) and `individual` (each participant pays separately). No billing schema or CMS behavior changed.
- Password auth now returns explicit codes/messages for unknown account, wrong password, duplicate registered email, invalid email, missing password, and too-short registration password. The client maps those codes through RU/EN/BE/ZH dictionaries; `Invalid credentials` is no longer surfaced to users. Registration server minimum is aligned with the existing 8-character client minimum.
- Static regression coverage: `npm run qa:group-individual-auth`; existing `qa:billing` and `qa:tz-show` also cover the group billing modes and participant-selection/budget contracts.

# 2026-08-24 — Belarus.by curated import safety hardening

- Removed the Catalog 2.0 importer's catalog-wide keyword/category taxonomy backfill after dry-run review showed it would propose 1,020 unrelated updates. Existing rows now receive new `theme_tags`, protected-area tags, aliases, UNESCO status, and Alesya eligibility only from a specific curated Belarus.by/UNESCO registry entry matched by exact normalized name/alias; ambiguous duplicate matches and location conflicts are review-only.
- `catalog:import:belarus-by` is preview-only unless `--apply` is explicitly supplied. The importer builds the entire plan before writes, enforces a non-bypassable curated-registry-size cap plus update/create safety caps; only the configured caps can be bypassed with explicit `--allow-large-change`. Apply is atomic in one PostgreSQL transaction, so a mid-run error commits nothing.
- Import provenance is insert-only for an existing `(catalog_id, source_url)` pair, making run rollback non-destructive. Rollback now compares the current row with the recorded `after_json` before restoring/deleting; post-import moderator edits are preserved and reported as `rollback-conflict` instead of being overwritten.
- No schema migration, public endpoint, provider, or Alesya scope change. Existing migration `052_catalog_v2_taxonomy_sources_photos.sql` remains additive. Required quick check: `node qa/verify-catalog-v2.mjs`; local database acceptance should run preview first and apply only after the plan is reviewed.

# 2026-08-24 — Belarus.by curated identity resolution

- Resolved the ten remaining Catalog 2.0 preview review cases without restoring fuzzy or proximity-based matching. Known legacy identities use ordered `preferredCatalogIds`; the selected row must still agree with curated location evidence, and a missing reviewed ID never falls through to an unrelated exact-name substitute.
- Added complete draft-safe metadata for the remaining curated objects plus object-level official sources where available. The Krasny Bereg children’s memorial explicitly treats the two known nearby estate/palace catalog rows as distinct identities rather than duplicates.
- Added a strict 1 km proximity create guard. It can only block creation and send an entry to `needsReview`; it never chooses a canonical row. This prevents safe-create fallbacks from producing a second location beside an unrecognised existing record.
- No schema migration, public API, RAG scope, or photo contract changed. Preview remains mandatory before `--apply`; the existing atomic import transaction, run snapshots, and conflict-aware rollback remain the write/rollback mechanism.

# 2026-08-24 — Official catalog/events push-ready release gate

- Canonical CMS Events source is locked to the supplied 05.05.2024 DOCX SHA-256 and exactly 179 source rows. Pre-push QA can regenerate byte-for-byte when `EVENT_DOCX_PATH` is supplied, but a Git checkout no longer depends on a machine-specific `/mnt/data` path; the committed snapshot itself is SHA/count/year validated.
- The official Belarus.by release remains fail-closed and now finishes with live public smoke validation: UNESCO/eco/Alexandria queries must return published cards with Belarus coordinates and rights-approved stored photos, Alexandria must retain `ethno-tourism` + `event-tourism`, and the public photo route must serve WebP before `READY` is printed.
- Stored official catalog WebP normalization keeps up to 1600 px width while release publication requires at least 1200x675. Existing official rows with missing/undersized stored images are reconsidered by the verified Wikimedia replacement pass instead of silently satisfying the gate with an old low-resolution image.
- Deployment applies SQL/Payload migrations, syncs the historical event source, builds/restarts services, and only then may run the explicitly backup-confirmed official content release. Local `.env.local` files and the Geoapify key file are forbidden in the push tree; runtime production `.env` remains outside Git.
- No fresh-schema migration history was fabricated. The supplied snapshot contains migration `052`; a clean database still requires the canonical historical migration set, while the production content release runs schema preflight before it mutates official catalog data.

# 2026-08-24 — Payload Admin operator UX hardening

- Payload content editors are grouped into task-oriented collapsible sections for Events, Pages, Page Blocks, Blog, Media, Menu/Links, Site Texts and Site Settings. Boolean content fields render as explicit switch controls and native document actions receive consistent alignment/responsive spacing; this is layout-only and does not change CMS storage columns.
- The operational `ResourceBrowser` now uses curated columns, status pills, structured drawers/editors, sticky action controls, tag chips and explicit switches instead of raw database-shaped tables/forms. Catalog manually editable fields now include address, working hours and internal source metadata.
- Catalog publication is no longer exposed as two independent controls: the editor uses `content_status`, and `published` derives `is_active=true`; every other status derives hidden public visibility. Archive/restore actions restore to a hidden draft.
- The Catalog editor shows the current image/license/attribution state above photo candidates; manual transition to `published` is rejected without a rights-approved photo. Official release scripts remain stricter and continue to require high-resolution stored WebP plus their existing source/coverage gates.
- Production landing deployment now reads `FRONTEND_URL` from the documented `.env.production` before legacy `.env` and uses `https://beltripplanner.com` as the fallback; this removes the stale `vandrouka.by` build fallback without introducing a new environment variable.
- Static release coverage adds `qa/verify-admin-cms-ux.mjs`, executed by the pre-push gate. No endpoint/provider/environment change; the catalog create API only extends its existing allowlisted payload with card fields already present in the canonical schema.

## 2026-12-25 — Server reliability and data consistency

- The API runs on Express 5 with one error handler; a failing request can no longer end the process. `src/app.ts` holds the routes, `src/index.ts` only starts the web process.
- Migrations, seeding, photo sync, indexing, exchange rates and reminders moved to the background worker that the web process supervises. `deploy.sh` is unchanged.
- Bookings, budget, route, selections and calendar change in one transaction under the trip lock. `PATCH /api/trips/:id/route/selections` keeps simultaneous choices of several members.
- Two trips may now contain the same paid place: the entry-fee expense id includes the trip.
- `GET /api/currency-rates` is new; the browser no longer downloads rates itself. Migration `099` stores them.
- Registration, login and email codes follow the updated contract in `AGENTS.md`. New answers: `INVALID_CREDENTIALS`, `VERIFICATION_ATTEMPTS_EXCEEDED`; new optional field `registrationId`. The `origin` field of the auth and friends requests is ignored. Migration `098`.
- Migration `097` indexes every foreign key. No existing column or row is removed by these migrations.

## 2026-12-25 — Lighter client and smaller modules

- A page loads the interface texts of its own language only; map, route editor, calendar, chat and exports load on demand. The first load of the dashboard fell from about 1.3 MB to 0.3 MB of compressed JavaScript.
- The 420 cards of `client/src/constants/attractions.ts` moved to table `legacy_attractions` (migration `100`) and are read through `GET /api/locations/catalog/legacy?ids=`. Catalog search also covers the translated descriptions.
- `tripsStore`, `TripRouteView`, `GroupChat` and `TripCalendarView` are split into data, logic and view files. Their exports and behaviour are unchanged.
- 43 client files without any import were removed.
- The rules that decide which CMS events are public moved to `client/src/lib/cmsEventRows.ts`, shared by the public answer and Alesya.

## 2026-12-25 — Tests, CI and documentation

- `.github/workflows/checks.yml` runs types, lint, unit, database, API and browser tests for every branch and pull request.
- The scripts that searched the sources for strings are gone. Their useful rules became tests: `test:events`, `test:trips`, `test:transport` in the client, `test:route`, `test:groups` and `npm run qa:db` on the server side.
- `qa/run-production-static.mjs` keeps its name and place in the release. It now checks facts about the release offline.
- `npm run qa:env:up -- --production` serves the builds. `npm run qa:bundle` limits the first load of every page.
- Instructions moved from the root to `docs/` with the index `docs/README.md`; long contracts moved from `AGENTS.md` to `docs/contracts/`. Old notes, patch folders and change lists were removed, git history keeps them.
- The language cookie follows opened pages only. A background request of the router no longer returns the previous language after a quick switch (`client/src/middleware.ts`).
- The personal pages request the profile and friends only with a session. A visitor on the way to sign-in no longer causes 401 answers.
- A new visitor loads the page once. The clean-up of old service workers and the first installation of the current one used to reload it up to three times and could drop typed text or a click. The page still reloads when an old worker, an old cache or a previous version is replaced.
- Loading the trip list still hides unfinished empty trips, and deletes only those untouched for an hour. It used to delete a trip that was being created in another tab or on another device (`isAbandonedTripShell`).
