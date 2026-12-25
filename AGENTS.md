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

- `client/`: Next.js 15 App Router, Auth.js bridge, dashboard, onboarding, trip workspace, Alesya UI/RAG, Payload routes.
- `server/`: Express 5 API, PostgreSQL, migrations, catalog/RAG, transactional email, WebSocket chat, trip synchronization.
  - `src/app.ts` builds the application (all routes), `src/index.ts` is the web process, `src/worker.ts` is the background process.
- `server/landing/`: Vite marketing landing served by Express.
- `qa/`: release, API, provider, Alesya, and browser checks.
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
- `node qa/run-production-static.mjs` fails when the first load of a page grows over its budget.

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

### Public Platform Navigation

The localized public application shell uses BELTRIP branding. Its desktop/mobile primary navigation order is: About the platform, free route planner, tourist catalog, public events calendar, tariffs. FAQ and Contacts live in the footer rather than the primary header. Public navigation exposes exactly one Account entry (auth for signed-out users, dashboard for signed-in users) and a four-language selector for `ru/en/be/zh`. Keep `/events` as the public events calendar; trip-workspace calendar/schedule is a separate authenticated feature.

Primary files: `client/src/components/PublicLayout.tsx`, `client/src/components/PublicLayout.module.scss`, `client/src/i18n/locales/*/translation.json`, and `client/public/beltrip-logo.webp`.

### Public Read-Only Trip Sharing

Trip route sharing is distinct from group invitations. `POST /api/trips/:tripId/share-link` creates a random 30-day public viewing token whose SHA-256 hash is stored in `trip_readonly_share_links` (migration `047_trip_readonly_share_links.sql`). `GET /api/trips/shared/:token` is the only unauthenticated trip-share read and returns a deliberately sanitized route/calendar snapshot: no member list, emails, chat, budget, organizer notes, tasks, invitation capability, or mutation endpoint. Public `/shared-trip/:token` is `noindex` and exposes no edit controls. QR codes and generic route sharing use this read-only link; group invitation QR codes continue to use the separate invite-token lifecycle. Never substitute one token type for the other.

Primary files: `server/src/trips/shareService.ts`, `server/src/trips/routes/index.ts`, migration `047`, `client/src/components/pages/SharedTripView.tsx`, `client/src/components/QRModal.tsx`, and `client/src/lib/pdfExport.ts`.

### Public Guest Planner

Owns the anonymous localized `/planner` preview and authenticated `/planner/import` confirmation, the narrow `/api/guest-planner/catalog|preview|import` facade, and session-only guest draft recovery. Anonymous preview never creates a user, trip, membership, route, or budget row. Canonical Belarus POIs are revalidated server-side with a hard five-place limit; foreign departure is transit-only. Route metrics come only from the configured OSRM response and degrade to a textual itinerary with null geometry, distance, and duration when geocoding or routing is unavailable. Import requires authentication, explicit confirmation, and an unexpired HMAC-signed draft; the draft UUID plus a transaction advisory lock makes retry/concurrent import create at most one trip. This subsystem must not reuse or change authorized onboarding, Alesya informational-guide, booking, or budget-ledger behavior. No database migration is required.

Primary files: `client/src/components/guest-planner/*`, `client/src/lib/guestPlanner.ts`, `server/src/guestPlanner/*`, and `qa/e2e/guest-planner.spec.mjs`.

### Canonical Catalog and Image Rights

Owns stable Belarus POI/food lifecycle, provenance, public filters, stored-photo rights, catalog RAG linkage, and content moderation. Public reads require active `published` rows. User-facing browse/discovery card grids (public catalog, trip Locations, guest planner, onboarding recommendations, and catalog-backed Alesya cards) request only entries with a publishable stored photo; entries without an approved publishable image remain available for exact-ID/data workflows but must not render as browse cards. Unknown/unverified entry cost stays null and must not render a “price on request / cost to be confirmed” label on these cards. Unknown price is null; rating needs a safe source, scale, and review count; duration is visit duration, not opening hours. A stored photo is public only with approval, attribution, allowed license, safe source page, and verification timestamp; otherwise the image region collapses. Hotels, availability, tickets, current prices, and opening hours remain live-provider data and never fall back to static catalog claims. Internal source references and supplier data are admin-only and must not enter public responses or RAG. Full contract: `docs/catalog-content-rights.md`.

Primary files: `server/src/catalog/*`, `server/src/seeds/locationCatalog.ts`, `server/src/trips/routes/locations.ts`, `server/src/rag/*`, catalog admin routes, catalog client cards, migrations `035_catalog_content_rights.sql`, `036_catalog_nullable_rating_compat.sql`, and additive Catalog 2.0 migration `052_catalog_v2_taxonomy_sources_photos.sql`, plus catalog QA.

Catalog 2.0 keeps the legacy primary `category` for compatibility and adds stable product `theme_tags`, `aliases`, UNESCO status, protected-area tags, and an `alesya_enabled` publication gate. Treat source-specific/raw tags as ingestion metadata, not product taxonomy. Public thematic collections are derived from `theme_tags`; UNESCO World Heritage, Tentative List, and Intangible Heritage must remain distinguishable even when the UI also offers an aggregate UNESCO collection. `location_catalog_sources` is internal provenance only and must never be serialized to public catalog responses or embedded into RAG text.

Belarus.by enrichment is a curated official-tourism coverage registry, not a general web copier. It may merge official taxonomy/provenance into an existing canonical row; it must not copy article prose or remote images wholesale. An unmatched registry entry may be created only from an explicitly reviewed creation payload with Belarus coordinates, locality/region, and BELTRIP-owned description, and every such create remains `draft` + inactive. Run `catalog:import:belarus-by -- --dry-run` before a write import. Every write import records a run ID and exact before/after taxonomy snapshots; `catalog:rollback:belarus-by -- --run=<id>` is the supported data rollback. Never publish imported drafts automatically.

Catalog photo discovery stores candidates separately from the canonical stored WebP. Search never publishes a candidate automatically. Wikimedia Commons candidates may be rights-verified only from per-file license metadata; Openverse is an aggregator and always requires explicit human confirmation against the original source page before import; Pexels requires its API key and preserves Pexels license/credit metadata; Unsplash API candidates are reference-only because the API hotlinking contract conflicts with BELTRIP's stored-copy pipeline, so automatic approval is blocked. Replacing a stored photo archives the previous WebP + rights metadata in `location_catalog_photo_history`; the admin rollback action restores the latest archived version.

### Trip Workspace

Owns discussion, route, locations, budget, calendar, tasks, settings, members, and cross-section synchronization. Server DB is source of truth. `free-day` route placeholders are protected and are never removable or exposed to external-map actions. Canonical attraction stops remove their catalog selection; generated service/custom stops such as restaurant/accommodation/user-choice rows may be removed directly from the persisted route without deleting a catalog selection. After direct route edits, adjacent legs and the calendar must be rebuilt/persisted together. Short route legs (up to roughly 2 km) may auto-select or offer walking inside route construction without changing the trip-wide preferred transport. An empty route uses a dedicated compact empty state and must not expose route-level external-map actions until at least one real stop exists. Booking is no longer a user-facing section; legacy booking tables/endpoints remain read-compatible until a separate data-retention decision.

Activity selections keep immutable attribution and revisioned audit; retained bulk selections are never recreated. Budget allocations use stable memberships and exact server arithmetic. Linked estimates are idempotent planning rows, never payment actions. Primary migrations: `037` and `038`.

### Participant Transport and Shared Map

Trip Workspace owns per-member departure/return/transit plans at `/api/trips/:tripId/participant-transport`. Migration `033_participant_transport_routes.sql` gives accepted memberships stable IDs and stores one versioned travel plan per current membership; append-only repair `034_participant_membership_id_insert_compat.sql` populates that ID for every legacy/current membership insert path. Membership removal cascades the plan so it disappears from reads, realtime, and map layers. Members edit only their own plan, organizers may coordinate any accepted member plan, curators read only, and outsiders have no access. Foreign origin/return/transit is allowed after geocoding; the participant destination is a geocoded Belarus city/place and is not required to be a tourist-attraction stop. Domestic Belarus flights remain hidden by default and car actions are navigation/fuel only, never booking.

Participant transport ETA is deterministic and timetable-independent. Car, bus, transit, walk, flight, and train use distinct local estimation models; train prefers the small Belarus rail graph and falls back to a rail-distance model. OSRM may be used best-effort for car/walk geometry but never controls the displayed participant ETA. All such ETA/distance values are visibly approximate and must not be described as a real train/bus schedule. The plan-level duration/distance describes the outbound arrival journey; return travel remains explicit in per-leg data. Manual participant transport cost is nullable, belongs only to that membership, and is projected into the individual budget estimate immediately (with budget load as self-healing fallback).

The authenticated route screen uses participant plans instead of the legacy shared onboarding departure as the source of arrival/departure. The shared map renders each participant route separately with stable color/toggles/text alternative. Shared itinerary legs inside Belarus are a different concept: their displayed/persisted ETA also uses the local per-mode estimator, while external routing may be used only for visual geometry. Alesya receives participant transport plans plus the requesting user identity and must keep those plans separate from shared itinerary legs.

Primary files: `server/src/trips/participantTransport.ts`, `server/src/trips/transportEstimator.ts`, `server/src/trips/routes/participantTransport.ts`, migration `033`, `client/src/lib/transportEstimator.ts`, `client/src/components/trip-workspace/ParticipantTransportPanel.tsx`, `TripRouteView.tsx`, `TripRouteMap.tsx`, and `client/src/types/participantTransport.ts`.

### Groups, Invitations, and Curators

Trip Workspace owns the organizer/member permission matrix, eight-person capacity, invite lifecycle, group close/archive state, and realtime access revocation. Exactly one organizer is the trip owner. Active pending invitations reserve capacity until accept, revoke, decline, or expiry; invite acceptance rechecks capacity under a trip-row lock. Only opaque random invite tokens leave the server and only their SHA-256 hashes are persisted. The legacy join-by-trip-id path fails closed.

Curators are separate, time-bounded admin assignments rather than members. They see only actively assigned trips and may read trip/chat/route/calendar/budget plus post visibly attributed chat advice. They cannot invite, manage members, mutate planning data, enumerate trips, or inherit profile/friend/payment access. Closing or archiving keeps authorized history read-only and revokes pending invitations. Migration `031_group_roles_curator_invites.sql` is append-only and preserves legacy memberships/invites, including over-capacity groups, while blocking new joins above the limit.

Primary files: `server/src/trips/access.ts`, `server/src/trips/groupService.ts`, `server/src/trips/routes/members.ts`, `server/src/ws/*`, `client/src/components/JoinTripClient.tsx`, group workspace components, and the Payload curator operations route.

### Alesya / RAG

Owns the strict-TZ Alesya informational-guide flow: two-pass semantic request analysis, shared group-chat/dedicated-guide scope, fresh trip route + calendar + current-city context, canonical RAG/catalog grounding, last-resort web fallback, and persisted group-chat replies. Alesya does not mutate trip/platform state and does not use hotel/restaurant/cafe/fuel/pharmacy live-service widgets. Full contract lives in `ALESYA_GUARDRAILS.md`; changes there require same-commit documentation update.

### CMS events and Alesya published-knowledge integrity (2026-10-09)

The 179 validated events form an immutable historical/annual-series baseline. CMS verified publications override only their matching source series/edition (`source_year` + `source_row`) even after editorial title changes. New verified published CMS events extend the baseline; drafts and unverified records must not be exposed through the public event API or assistant context. A historical bootstrap seed (`archived`/`historical`) never overwrites the verified source. The AI Next routes query current approved CMS entries via `client/src/lib/alesyaCmsEventContext.ts` for each question; if Payload is unreachable, use the baseline without pretending it is current. This does not reindex or replace the independent Express catalog RAG. Client-provided legacy chat history must be limited to user/assistant role text, with strict size bounds. QA: `node qa/verify-cms-alesya-publication.mjs`, `node qa/verify-alesya-chat-history.mjs`. Media check: `node qa/verify-event-media-coverage.mjs`. Payment flows are outside this change.

### Public multilingual editorial content — Localization Wave 5 (2026-10-11)

Reader-facing CMS `pages` and `page-blocks` are published only on their exact locale (`ru`, `be`, `en`, `zh`). Do not fall back to a Russian CMS body on non-Russian routes. Built-in legal/about/pricing content continues to use the per-language i18n dictionaries when no matching published CMS page exists; additional dynamic CMS-only pages return 404 until a reviewed translation is published.

CMS site-text/link/media-ALT and SEO overrides must be language-specific: missing non-Russian values fall back to bundled i18n/SEO copy or remain absent, never silently leak `value_ru`, `label_ru`, or `seo_title_ru`. Legal entity names, contact values and explicit photo attributions are factual fields, not automatically translated.

Approved `cms.blog_posts` use `source_locale` plus optional JSON `translations` keyed by target locale. Translated versions require complete title/excerpt/content and `sourceDigest` matching SHA-256 of the current original `[title, excerpt, content, tags, author_role]`. A changed original invalidates stale published translations immediately; articles without reviewed translations are not shown on other language feeds. The app never machine-translates user-submitted text. Additive migration `20261011_080000_blog_localization` must be applied in the standard release process. No changes to moderation, user content, or existing post IDs. QA: `node qa/verify-localization-wave5.mjs`. Do not publish draft translation fields or change this fail-closed behavior without an explicit product decision.

### Payload Admin and CMS

Admin UI Wave 6A: The dashboard period range comes from read-only `/api/admin/overview.period` and must match the SQL filter. Custom `/admin/data` views use native Payload Nav/Header when present, otherwise a single collapsible fallback; never duplicate native chrome or add a second tab-specific top bar. Editing/JSON drawers and one dismissible error toast are portaled to `document.body`, with repeat errors refreshing the timeout. Bookings and notifications remain functional backend resources but are hidden in CMS navigation and custom data browser by product decision. QA: `qa/verify-wave6a-admin-shell.mjs`.

Admin UI Wave 6B: CMS Messages now use an admin-only, read-only grouped endpoint `/api/admin/resources/grouped/messages` (30 trips per page; 50 messages loaded on expansion) under the existing moderation role policy. Search and child paging operate on actual message rows, hide/restore still uses the audited transactional PATCH `/api/admin/moderation/messages/:id`, and CSV export remains the existing flat resource endpoint. Do not disclose private group chats to public reads, prefetch all messages, or change payment endpoints. QA: `node qa/verify-wave6b-message-groups.mjs`.


Payload at `/admin` is the only supported administrator UI. PostgreSQL `public` tables remain the source of truth for users, trips, routes, budgets, calendars, tasks, bookings, messages, memberships, invites, friends, escort requests, news, catalog, billing, and RAG status. Admin APIs use explicit resource/field allowlists; never restore mirror collections or `admin:sync`. Failed catalog reindexing is retried only through authenticated `POST /api/admin/content/catalog/:id/rag`; it records an audit entry and must keep reporting `pending` until Express confirms success.

Payload owns administrator accounts and site content in schema `cms`: `site_settings`, `site_links`, `site_texts`, `site_media`, `pages`, `page_blocks`, `events`, `blog_posts`, plus Payload internal tables. The retired `participants`, `championships`, `opportunities`, `jury_members`, and `faq_items` tables may remain in PostgreSQL only for rollback/history; they are not registered in Payload Admin and their old public API routes return `410`. Public FAQ/pricing FAQ content comes from page blocks or localized site-text fallbacks, not the retired FAQ collection. `site_texts` is for public/product copy only: internal BELTRIP Admin strings such as `adminDashboard.*` are deliberately excluded from synchronization, public delivery, and the editable CMS list so editors cannot break the CMS interface itself.

CMS contracts:

- Site text overrides are localized RU/BE/EN/ZH and fall back to bundled i18n when a CMS value is absent/draft. `admin:sync-site-content` is idempotent and must not overwrite editor changes unless explicitly run with its overwrite option.
- Static pages use `draft`/`published`, locale, rich text, page SEO, and optional ordered `page_blocks`. Supported page slugs include `about`, `tariffs`, `contacts`, `privacy`, `terms`, `payment-info`, `cooperation`, and `faq`. Page blocks support section/callout/image/CTA/FAQ; actions accept only internal paths, HTTPS, `mailto:`, or `tel:`.
- `site_media.slot_key` is the stable public visual binding. Published media is exposed only when rights are not `review`; permission/licensed media additionally requires the verification/source data defined by the public CMS serializers. Licensed media requiring attribution must retain/display that attribution on consuming surfaces. Current reserved slots include `auth.hero.background`, `landing.place.<id>`, and `seo.default-og`; page blocks can reference arbitrary verified slots such as `page.<slug>.*`.
- Site settings own brand/contact/legal details, default SEO, landing hero videos, and footer/developer values. Structured JSON-LD must consume these CMS values and must not invent company or pricing facts.
- Admin editing UX is intentionally operator-oriented: long Payload forms are grouped into collapsible sections, boolean content fields render as explicit on/off switches, and document action buttons stay aligned. The custom operational resource browser uses curated columns, sectioned editors, status pills, a current-photo/rights summary, and one publication status instead of exposing raw database flags. Manual Catalog publication requires a rights-approved photo; do not regress to flat field walls, naked checkboxes, duplicated navigation tabs, or separate `content_status` + `is_active` publication controls.
- Product analytics/PostHog reporting is not part of Payload Admin. Browser analytics may remain consent-first in the customer application, but `/admin` is an operational/content panel only.
- Admin sign-in is email + password. Login-time TOTP/2FA is disabled by product decision; the old TOTP database columns may remain only for rollback and must not be exposed in the current Admin UI. The custom `/admin/account` view allows a signed-in administrator to change their own name/email/password and sign out; role changes remain superadmin-only.
- `superadmin` alone manages admin accounts/roles and reads the audit log. `admin`, `content-manager`, and `moderator` have section-specific access.
- Directus is not an active application dependency. Keep its database schema/volume for rollback until a separate deletion decision.

Append-only Payload migrations `20260824_090000_cms_site_content_calendar` and `20260824_110000_cms_finish_admin_auth` establish the current CMS structures. Never use schema push to replace them.

Primary files: `client/src/admin/*`, `client/src/app/api/admin/*`, `client/src/app/api/cms/*`, `client/src/payload/*`, `client/src/lib/cmsSiteContent.ts`, `client/src/lib/useCmsPage.ts`, `client/src/lib/seo.ts`, `server/src/routes/publicCms.ts`, and `docs/admin-payload-deployment.md`.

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

## Billing and WebPay Contract

Billing is server-authoritative. `billing_payments` / `billing_subscriptions` created by migration `048_billing_webpay_foundation.sql` are the only payment entitlement source; profile JSON, Zustand/localStorage, trip budgets, redirect URLs, and browser-submitted amounts must never grant paid access. Plans are priced in BYN by server env and stored in minor units. Missing final prices are explicit development placeholders and production checkout stays blocked.

Trip billing has two organizer-selected modes: `organizer` means one verified organizer payment creates a trip subscription covering every accepted participant for the active period; `individual` means each participant needs their own active user subscription. Invite acceptance never requires payment for base trip access: an authenticated accepted member on `FREE` opens the normal trip workspace and is governed by FREE limits. `paymentRequired` must not be used as a workspace-entry gate. Individual subscriptions and organizer-paid trip subscriptions only upgrade effective entitlement for paid features. Premium endpoints themselves remain server-gated by effective tier/capability.

Provider contract: local `mock` exists only outside production and exercises the real BELTRIP payment/subscription state machine. Real WebPay payload/signature/callback behavior must not be guessed before current merchant documentation/credentials arrive. Cards + ERIP are supported product methods. A success/return URL is never proof of payment; only an authenticated, idempotent provider result may activate entitlement.

Billing tester privileges are server-side and audited. `BILLING_TESTER_EMAILS` is the preferred owner/tester allowlist. A tester may grant/revoke only their own user subscription or a trip they own. Hidden tester UI/secret claim is not an authorization boundary; server checks are mandatory. Mock payment resolution remains limited to the payment owner. Never add a client-only premium flag, shared secret in browser code, or unaudited production backdoor.

Production real-money blockers: final BYN prices, current WebPay merchant/sandbox credentials + official contract, company legal requisites, approved refund rules, receipt/fiscal-document ownership/sample, and HTTPS callback/return URLs. See `docs/billing-webpay.md`.

Primary files: `server/src/billing/*`, migration `048`, `client/src/components/BillingDashboard.tsx`, `client/src/store/subscriptionStore.ts`, `client/src/types/billing.ts`, `/payment-info`, and billing QA.

## Alesya Product Contract

Alesya is a Belarus travel information guide, not a universal assistant and not a platform-control agent. Keep both customer-approved surfaces: group chat and the dedicated trip section. They must use the same scope and answer pipeline.

Canonical request flow:

1. Load the freshest persisted trip route, actual calendar/activity schedule, and the current user's city when a live location is available; unknown current city must remain unknown.
2. Pass #1 uses the LLM only as a semantic request analyzer over the full user message, recent dialogue, and trip context. It may return multiple intents/entities/references and a semantic RAG query. Keyword/regex hints must never decide the final category.
3. Retrieve canonical catalog/RAG grounding from the semantic query. Web search is allowed only as a last fallback when internal grounding is weak or missing; web results may enrich facts but cannot create new canonical POI recommendations. Alesya's strict runtime does not call live hotel/restaurant/cafe/fuel/pharmacy services or live transport-provider search.
4. Pass #2 receives the original message, analyzer JSON, recent dialogue, fresh trip context, and retrieved facts, then produces the natural-language answer.
5. Ask a clarification only when the full context still leaves two or more materially different interpretations. Never ask the user to choose a category merely because a message contains multiple intents.

Critical invariants:

- Scope is travel in Belarus: current route, sights, local recommendations, transport/logistics, and typical tourist questions. A foreign city is allowed only as departure/return/transit context for a Belarus trip. Off-topic/general-knowledge requests receive a short scope refusal.
- Alesya is informational only. It must not add/remove/reorder route points, change dates, budget, transport, calendar, participants, tasks, profile, payments, or any other persisted platform state. Do not emit, parse, validate, or execute Alesya `ACTION` blocks on the strict group/dedicated-guide path.
- Every substantive answer uses the current persisted route and full schedule when available; do not infer `currentCity` from departure, destination, or first route stop.
- Resolve pronouns and follow-ups (for example `он`, `там`, `после него`, `завтра`, `во второй день`) from recent dialogue + trip route + schedule before asking a clarification.
- Canonical BELTRIP catalog/RAG is the source of tourist POI recommendations. Web is a fact-enrichment fallback only. Never invent prices, hours, schedules, availability, coordinates, or places.
- Group-chat Alesya replies persist server-side and broadcast. Dedicated trip-guide replies use the same semantic/scope logic but are not required by the base TZ to persist as group-chat history.
- OpenRouter remains the only model API. Chat/classification use the configured exact model/provider policy; provider failure must not mutate data.
- `INTERNAL_AI_USER_ID` must remain a valid UUID for persisted group-chat Alesya messages.

Read `ALESYA_GUARDRAILS.md` before touching any related file.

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

Run smallest relevant set during iteration, then full affected subsystem before push.

The reproducible local QA foundation is documented in `docs/local-qa-environment.md`. For packages that need API, browser, realtime, migrations, or deterministic providers, use the isolated gate below; it rejects non-local/production-like database targets before connecting and preserves the QA volume on normal shutdown.
On Windows hosts where the default PostgreSQL port `55432` is reserved, set the local-only `QA_DB_PORT` override before the gate; Docker, the generated database URL, and status reporting must remain synchronized.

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
npm run test:catalog      # when catalog/content/image rights change
npm run test:guest-planner # when public planner/import changes
npm run test:analytics    # when analytics/admin privacy changes
npm run test:alesya       # when Alesya/route/booking changes
npm run build

cd ../server
npm run type-check
npm run test:participant-transport # when per-participant transport/map changes
npm run test:activity-budget # when activity attribution or participant allocations change
npm run test:http-errors # when routes, middleware or error handling change
npm run test:auth-accounts # when registration, login or email confirmation change (needs a disposable database)
npm run test:trip-consistency # when bookings, budget, route or calendar writes change (needs a disposable database)
npm run test:currency-rates # when currency conversion changes (needs a disposable database)
npm run test:auth-rate-limit # when auth limits, auth BFF routes or client IP forwarding change
npm run catalog:validate # when canonical catalog/content changes
npm run test:catalog     # when catalog/content/image rights change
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

Production auto-deploys on every push to `deploy`. GitHub Actions `.github/workflows/deploy.yml` POSTs to `POST /api/deploy` on the Express server (`server/src/routes/deploy.ts`); the endpoint verifies a `Bearer DEPLOY_SECRET` token, refuses branches other than `deploy`, refuses concurrent deploys with HTTP 409, immediately responds `202`, then spawns `bash /var/www/vandrouka-git/deploy.sh`. The workflow then polls `GET /api/health` (up to 24 × 10s) and fails the run if prod does not return 200. Diagnostic endpoints `GET /api/deploy/log` (last 30 KB of `/tmp/vandrouka-deploy.log`) and `GET /api/deploy/status` (live `pm2 jlist` snapshot + `deployInProgress`) are bearer-authenticated. `DEPLOY_SECRET` lives only on the VPS `.env` and in the GitHub Actions secret `VANDROUKA_DEPLOY_TOKEN`; never commit or log it. Manual fallback remains: `ssh root@87.232.65.200 && cd /var/www/vandrouka-git && ./deploy.sh`. Setup steps, secrets env names, and rotation procedure live in `DEPLOYMENT.md`.

Read `docs/production-deployment-runbook.md` only for an explicitly authorized deploy/release task. Never deploy, access the VPS, or run production migrations from routine development work.

## Active Product Invariants

- 2026-08-13 onboarding draft recovery: restored onboarding draft IDs are verified before reuse; a missing draft is replaced once so invitation and completion actions share one persisted trip. Step 7 "create later" clears selected and persisted route stops while retaining and rendering the departure point as the workspace origin, including when there are zero stops. Invite delivery success requires provider confirmation; no endpoint or migration change.

Historical and superseded behavior lives in `docs/integration-ledger.md`; read it only for regression or merge-context work.

- 2026-08-16 billing: migration `048` establishes server-authoritative BYN billing, organizer-paid vs individual trip entitlement, non-production mock checkout, audited tester overrides, and provider-safe WebPay scaffolding. Real WebPay remains blocked pending official merchant credentials/contract and legal payment content.
- 2026-08-17 group/individual isolation and auth UX: onboarding `friends` persists `workspace_mode=group` before invitations; active groups cannot be downgraded to solo while another member or live invitation exists. Participant activity assignment mutations are membership-scoped, ordinary members cannot bulk-replace/reorder the shared catalog set or change shared day/time/status metadata, and route removal drops only the current participant assignment when other selectors remain. Catalog `entry_fee` is treated as a per-person price in the shared ledger, regenerated/transport expenses invalidate stale allocation rows, and route/calendar traveler counts no longer double-count the organizer. Password login and registration validation return typed, localized client errors instead of generic `Invalid credentials`. No CMS behavior is changed.
- 2026-08-01 activity/budget: migrations `037`/`038` add immutable selection attribution/audit and exact membership allocations. Role-scoped totals and linked estimates remain non-payment planning data.

- 2026-08-01 participant transport/shared map: append-only migrations `033` and `034` add stable membership IDs, legacy/current insert compatibility, and one revisioned travel plan per current member. Members edit themselves, organizers may edit accepted members, curators read only, and stale concurrent writes return `409`. Foreign departure/return/transit is provider-geocoded while the arrival POI is a persisted Belarus route stop; domestic flights are hidden and car exposes no booking action. Provider freshness/status/source/timestamp are explicit, unavailable geometry is dotted/textual, participant lines have stable color plus non-color differentiation, and membership deletion removes the plan. The transport-cost interface is nullable/read-only and does not mutate the budget ledger.

- 2026-07-31 group access lifecycle: migrations `031` and `032` add closed/archived group state, canonical hashed-token invitations, curator assignments, persisted chat author roles, audit records, and capacity reporting without deleting legacy memberships/invites. Append-only migration `041` restores nullable invite responder attribution on schemas where `031` was recorded partially. Exactly one owner-organizer controls invitations and members; accepted members plus active pending reservations are capped atomically at eight. Token accept/decline is idempotent, addressed invites enforce normalized email, join-by-trip-id fails closed, and closed/archived groups are read-only. Admin-assigned curators see only active assignments, can read route/calendar/budget/chat and post attributed advice, and lose HTTP/WebSocket scope on revocation.
- 2026-07-31 catalog content/rights: additive migrations `035` and `036` add lifecycle, provenance, locale fallback, freshness, nullable rating/duration, photo-rights, and RAG status metadata without deleting catalog rows. Migration `036` repairs legacy `location_catalog.rating NOT NULL` schemas so an unknown rating can remain null as the public contract requires; append-only migration `040` restores two nullable provenance columns on schemas where `035` was historically recorded only partially. Canonical seed reruns preserve unrelated/admin-moderated rows and approved photo provenance. Public catalog/guest/RAG reads are active+published only; filters are server-side with explicit unknown-price policy and stable pagination. Unverified ratings, volatile claims, internal source references, and unlicensed images stay hidden. Photo import pins validated public DNS and bounds redirects, timeout, type, and size. `catalog:validate` writes the sanitized quality report; static lodging fallback is forbidden.
- 2026-07-29 onboarding/workspace visual simplification: weather/location controls and the personal Alesya tab are removed from the main dashboard; a localized Alesya section now lives inside each trip. Onboarding budget uses numeric amount/percentage inputs whose total cannot exceed 100%, step 7 keeps visit POIs only and clears legacy food/lodging selections, step 8 centers five transport tiles, and step 9 counts the owner plus selected and emailed participants while enforcing the full four-second completion animation. Route/map markers use blue attractions, orange hotels, red restaurants, and black origin. The trip budget no longer duplicates estimates in a “Possible expenses” card; estimated rows remain in the ledger. Trip navigation is compact and Locations has no route shortcut or horizontal overflow. No migration or endpoint removal.
- 2026-07-29 trip workspace and onboarding repair (partly superseded by the visual simplification above): the personal shell had a dedicated per-user Alesya tab, no trip dropdown/new-trip shortcut, and members leave shared trips instead of attempting owner deletion. Profile overview/security clutter was removed. Onboarding email invites now await real transport delivery, category allocation and totals up to 1,000,000 are supported, and completion keeps its visible staged loader. Route scheduling spreads verified locations across the full selected date range while respecting travel/visit time; calendar reorder persistence uses one bounded batch write and one broadcast. Location catalog supports a server-backed city filter. The booking UI, links, workspace prefetch, and admin reporting surfaces are removed while legacy tables/endpoints remain for compatibility. Payload admin can create/update news and edit allowlisted user/trip fields with audit records.
- 2026-07-29 onboarding step-7 service selection: food and lodging are now explicit per-attraction actions with distinct colors and individual removal. Food is selected from canonical `location_catalog` records; lodging is fetched from named OSM Overpass results through bounded same-origin `POST /api/places/lodging`. New drafts persist only user-selected service stops, never synthetic placeholders or invented prices; legacy drafts without the additive field retain compatibility lookup. Route geometry now keys off semantic coordinates/legs so unrelated parent renders do not restart the map. The AI/provider cost inventory is maintained in `docs/ai-and-onboarding-cost-audit.md`.
- 2026-07-29 auth rejection recovery: protected client requests now join the single in-flight access-token refresh during cold hydration instead of issuing parallel unauthenticated trip/workspace/chat requests. A refresh `401`/`403` clears the persisted application/Auth.js session once and redirects through normal auth state, while refresh network, timeout, malformed-response, and `5xx` failures preserve the session and surface the provider failure rather than misreporting `Unauthorized`. Expected in-flight trip `401` cancellations are not logged as runtime errors.
- 2026-07-29 four-locale public frontend contract: the Next.js application and production Vite landing share `ru`, `be`, `en`, and Simplified Chinese `zh` locale codes, namespaced language storage/cookie, locale-prefixed links, and stable-ID localized editorial/catalog content. An explicit URL locale wins; authenticated profile synchronization happens only after auth navigation, is serialized, and a failed profile PATCH keeps the device selection with a localized warning. Payload admin remains Russian. Application-owned Alesya labels and safe degradation messages are localized without changing its API, provider, scope, action, or persistence rules. Required release checks now include canonical dictionary parity/placeholders, synchronized landing resources/data, 420-attraction translation coverage, and the `ru → be → en → zh` browser persistence flow.
- 2026-07-29 OpenRouter-only Alesya: client and server model calls now use only OpenRouter with the exact default model `google/gemini-3.1-flash-lite`. Requests disable model/provider fallback and require parameter support; embeddings also use the OpenRouter endpoint and key. Groq, HCNSEC, direct OpenAI, and misleading `groq.ts` client naming are removed. OpenRouter failure retains the deterministic non-mutating degradation path; no public API changed.
- 2026-07-29 mixed-route persistence compatibility: append-only migration `028_route_legs_transit_mode.sql` adds internal `transit` to the existing route-leg mode check. The product-level `mixed` transport setting already maps to `transit`; the migration makes fresh route writes and startup backfill consistent without rewriting existing rows.
- 2026-07-29 env secret containment: tracked `client/.env.production` and `server/.env.production` were removed and local/production env exceptions were deleted from gitignore. Only `.env.example` templates may be committed; runtime credentials remain in ignored `.env.local`/external production env files. Any credential previously committed in those files must be rotated because deletion from the current tree does not erase git history.

- Trip budget layout: `TripBudgetView` desktop total card must use `align-self: start`; do not restore the removed “Possible expenses” card. Estimated route, lodging, food, transport, and reserve rows belong in the main ledger.
- Trip-card imagery: personal-session cards are information-only and must not render POI images or a carousel. Profile recent-trip cards may use only images from places included in that trip; never use generic/category/random travel-image fallback and show a neutral placeholder when no place image exists.
- Profile language: the profile overview exposes the shared RU/EN/BE/ZH language switcher. A change must update i18n immediately, persist the locale cookie/local storage and authenticated profile preference, and keep the user on the localized version of the current route.
- Catalog category filters: `location_catalog.category` stores normalized app groups (`culture`, `food`, `nature`, `entertainment`). `CATEGORY_GROUPS` in `server/src/trips/routes/locations.ts` must include those values as well as legacy raw source categories; otherwise Food, Culture, and Entertainment return zero results while Nature still works.
- Trip AI guide UX: the desktop trip sidebar places Alesya third. The dedicated guide page has one compact localized personal-guide heading and otherwise remains conversation-only, sending all questions through the contextual AI/RAG path; do not restore context headers, quick-prompt/spotlight controls, source blocks, restaurant-pick cards, or the transient waiting pill. Retrieval sources remain internal grounding data. A named catalog miss may use only the existing Belarus-restricted server geocoder; provider/model coordinates remain untrusted.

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
3. Update this file or its referenced contract in same commit when adding/removing:
   - endpoints, routes, migrations, providers, env names;
   - auth/session/email behavior;
   - Alesya/RAG/action/scheduling/budget behavior;
   - deployment/runtime topology;
   - required tests, known risks, or ownership boundaries.
4. Update `ALESYA_GUARDRAILS.md` for every Alesya-related contract change.
5. Append behavior and compatibility impact to `docs/integration-ledger.md`.
6. Re-read docs after conflict resolution. A clean merge can still reintroduce old bugs.
7. Refuse a shortcut that violates documented invariant; explain conflict and implement compatible path.

If documentation disagrees with tested code, stop, investigate, fix discrepancy, and update both. Never silently preserve stale instructions.

### 2026-08-15 Belarus.travel One-Shot Import QA

Belarus.travel scraping is a manual one-shot ETL only and must never run from app startup, PM2, cron, or user requests. Before a full scrape, the 20-card live preflight must run parser checks, real photo normalization checks, live field/photo checks, and the Geoapify coverage gate. Attraction coordinate coverage below 75% blocks the full scrape. The full snapshot independently records/enforces the same 75% coordinate-coverage minimum; a below-threshold snapshot may be retained for diagnostics but must not be imported. Photo QA must use the real catalog photo pipeline (`probeCatalogPhotoFromUrl` / Sharp WebP), not a synthetic fetch. Missing source photos remain explicit quality issues rather than fabricated placeholders. Geo fallback must prefer exact source address/POI evidence, may recover an explicit rural locality from source prose, and must reject title-locality conflicts rather than invent or silently drift coordinates.

### 2026-08-15 Belarus.travel staged snapshot publication

- Belarus.travel bulk ingestion uses a staged snapshot workflow, never a crawl directly coupled to PostgreSQL writes.
- `catalog:belarus-travel:preview100` scrapes exactly 100 landmark pages into a clean dedicated snapshot with photos and Geoapify, requires at least 75% coordinate coverage across attraction cards, imports only `ready` non-lodging rows into the currently configured PostgreSQL database, then runs `rag:index` so Alesya can retrieve them immediately.
- `catalog:belarus-travel:production3000` does the same for exactly 3000 discovered landmark pages. A failed snapshot coverage gate prevents database import; `needs-geocode`, `lodging`, and `failed` rows remain snapshot-only.
- Snapshot DB import uses the already-downloaded normalized WebP files; it must not redownload source photos. Moderated catalog rows remain protected. These scripts write to whichever `DATABASE_URL` the server process is configured to use: a local run updates the local app; a production-site update requires running the same command in the VPS production environment after deployment.

### 2026-08-24 Belarus.by curated catalog import safety

- `npm run catalog:import:belarus-by` is preview-only by default. Database writes require explicit `--apply`; never change this to implicit writes.
- The importer may enrich an existing catalog row only from a specific curated registry entry matched by an exact normalized canonical name/alias or an explicit ordered `preferredCatalogIds` mapping for a reviewed legacy rename/duplicate. Reviewed-ID matches still require non-conflicting region/coordinate evidence; if the reviewed ID is absent, a different exact-name candidate is not silently substituted. Keyword/category heuristics, fuzzy matching, proximity matching, and catalog-wide taxonomy backfills are forbidden on the apply path. Proximity is used only as a strict 1 km create-blocker so an unmatched curated entry cannot create a near-duplicate; explicitly reviewed distinct nearby identities may be excluded. Every ambiguity goes to `needsReview`.
- Build and safety-check the full plan before opening the write transaction. Normal apply is one PostgreSQL transaction; planned updates/creates may never exceed the curated registry size; configured update/create caps may be bypassed only with explicit `--allow-large-change` after human review.
- `location_catalog_sources` writes from this importer are insert-only on `(catalog_id, source_url)` so rollback never mutates pre-existing provenance. Rollback must preserve any taxonomy/draft edited after import and report `rollback-conflict` rather than overwriting moderator work.
- Quick regression: `node qa/verify-catalog-v2.mjs`. After deploying against a real DB, run the preview first, inspect `plannedUpdates`, `plannedCreates`, `needsReview`, and `safety`, then run with `--apply` only if the plan is expected.

## Official catalog + events release contract (2026-08-24)

- `data/events-2024-05-05.json` is the canonical structured snapshot of the supplied 05.05.2024 document: exactly 179 events, source year 2024. Never shift those dates into a newer year. Payload sync imports them as historical archive records.
- New/current event dates must be verified separately in CMS. Missing price is unknown, never silently "free".
- Belarus.by catalog enrichment uses the curated registry in `server/src/catalog/belarusByRegistry.ts`; provenance stays internal. Public UI/Alesya use canonical card fields, not source URLs.
- `npm run catalog:release:belarus-by` is fail-closed. It requires schema preflight, zero importer `needsReview`, rights-approved high-resolution stored photos, atomic draft publishing, release coverage validation, canonical catalog validation and RAG reindex.
- Do not weaken photo identity/license gates to get a green deployment. Resolve ambiguous candidates manually in the CMS.
- The exact Alexandria festival location is a first-class catalog card and must remain tagged for `ethno-tourism` and `event-tourism` with real coordinates.
- Production deploy must apply server SQL migrations and Payload migrations before content sync. Keep real `.env*`/keys outside Git.
- `scripts/release-official-content.sh` must finish with live public smoke checks for the 179-event 2024 archive, UNESCO/eco/Alexandria catalog rows, Belarus coordinates, stored-photo flags, Alexandria theme tags, and a working public WebP photo route before it prints `READY`.

## Product P0–P2 integrity safeguards (2026-10-09)

- Calendar upsert IDs are globally unique but writes are **trip-scoped**. A foreign trip's event ID must produce a conflict without changing any row. Batch upserts must roll back atomically if any ID belongs to another trip.
- Only the trusted Next AI service, carrying `SERVICE_TOKEN` **and the actual user's bearer token**, may persist an AI-authored chat message through `/api/internal/trips/:tripId/messages/ai`. The browser route `/trips/:tripId/messages/ai-reply` rejects all posts; never restore browser-supplied AI author attribution. Failure to persist cannot appear as a saved AI message in the UI.
- `trips.start_date`/`end_date` are authoritative after onboarding. Settings saves also synchronize the `travelDates` creation-state snapshot and regenerate the route-derived calendar only when dates actually change; shortening dates that would strand stops or manually scheduled events returns HTTP 409, never silently drops/relocates them.
- Route leg metadata (`segments_json`, booked booking IDs, mode) belongs only to its exact ordered `(from_stop_id,to_stop_id)` pair; don't reuse old legs based on array positions after reordering.
- Confirmed bookings require a positive real amount; pending zero-amount drafts are allowed, negative amounts/refunds need a dedicated workflow. Payer and participants must be trip members; members cannot record another member as payer.
- Chat pagination uses a base64url cursor of `{t: ISO timestamp, id: message ID}` with stable PostgreSQL `(created_at,id)` descending order.
- Poll creation/voting follows the same paid-plan gate as other group chat actions. Revisit only if product explicitly chooses a separate free-poll entitlement.
- Run `node qa/verify-product-p0-p2-fixes.mjs`, `node qa/verify-five-targeted-fixes.mjs`, `node qa/verify-alesya-route-grounding.mjs`, full backend/frontend builds and production QA before deployment. Functional E2E and two-user PostgreSQL tests are still required for release acceptance.

## 2026-10-09 — Wave 2 CMS publication and annual-event calendar

- Public `GET /api/cms/events` is allowlist-filtered *after* serialization: published + verified or archived + verified/historical only. A draft/unknown CMS status must never be mapped to `published`.
- All 179 historical source rows are annual event **series**, not automatically confirmed dates for subsequent years. The public date wheel may use their months as seasonal discovery only; exact matching of day requires a verified edition in the selected year. Never mutate route dates to fake a future edition.
- For a confirmed new edition using the same `sourceRow`, suppress redundant seasonal baseline selection for that annual series.
- Maintain consistent Russian/Belarusian/English/Chinese notices for unconfirmed annual-event dates outside public and dashboard card grids and on event detail pages; no annual-date badge on individual cards (product UI decision 2026-12-13). On the landing desktop calendar, align the cards to the selected date wheel center. Keep place titles responsive to card width; preserve full words wherever they fit. Run the updated mobile iPhone static regression and visual checks on desktop/tablet/phone.
- New required offline regression: `node qa/verify-wave2.mjs`; original `qa/verify-cms-event-integrity.mjs` is retained. Live E2E and restore tests are separate release gates.
- Payment processing, billing, WebPay, and associated business rules are explicitly outside this wave.

## Wave 3 — Server Integrity (2026-10-09)

- Full `PUT /trips/:tripId/route` validates every leg endpoint against stop IDs in the same submitted graph; stop IDs must be unique. Foreign or dangling stop IDs are rejected with 400 *before* route deletion. Route replacement obtains a `trips` row `FOR UPDATE` lock inside its PostgreSQL transaction, serializing full replacements for the same trip. This prevents interleaved DELETE/INSERT; it does **not** implement stale-client revision conflict detection.
- `PATCH /trips/:tripId/creation` merges against the latest state inside a row-locked transaction, protecting independent simultaneous partial edits. Lazy initial-state creation uses compare-and-set to avoid overwriting state saved by another request. Existing full `PUT` still needs revision-precondition design for stale snapshots.
- Authenticated `/trips/:tripId/workspace` hides SQL/internal exceptions behind sanitized section errors; details remain server-side. Responses use `private, no-store`.
- Run `node qa/verify-wave3-server-integrity.mjs`, `node qa/verify-wave2.mjs`, `npm --prefix server run type-check`, `npm --prefix server run build`, plus client type-check/build before deploying. Validate conflicts with a real isolated PostgreSQL and multi-user Playwright E2E before considering Wave 3 fully production-proven. Payments excluded.

## Wave 3: CMS / Trip UI correctness (2026-10-09)

- Payload `RootLayout` is the sole admin chrome. Custom AdminDashboardView/AdminDataView/AdminAccountView return their page content without a nested `DefaultTemplate`, to avoid duplicate nav/header.
- `server/src/trips/mapper.ts` serializes PostgreSQL `DATE` with `tripCalendarDay` into calendar-only `YYYY-MM-DD`; never pass a pg Date directly to JSON for trip start/end, which shifts days in some server timezones.
- Admin resource trip dates are SQL `to_char(...::date,'YYYY-MM-DD')` strings. Admin date editor validates actual calendar days, and writes explicit `::date`. Avoid `new Date(YYYY-MM-DD).toISOString()` for calendar-day persistence.
- Onboarding draft reuse requires explicit `onboardingCompleted: false` and server verification before updating a trip. Finished/legacy trips are never auto-selected as new-wizard drafts. Keep autosave from overriding completion.
- My Trips cards have equal fixed height and title clamping; expose the full trip name in the title tooltip.
- Admin trip button labeled `JSON` retains JSON viewer, and member-only `ready` presentation is `Finished`; these do not change persisted statuses.
- Run `node qa/verify-wave3-ui-admin-trips.mjs` and previous Wave 2 / Wave 3 QA, followed by client/server type-check and builds before any release. Do not push or deploy without explicit user approval.

## CMS Wave 7: native chrome, organizer transfer, catalog photo, audit

- Payload `RootPage` alone owns the native admin header and navigation on Dashboard and Data custom views. Do not reintroduce `AdminChromeFallback` markup or a parallel sidebar. Verify `/admin` and `/admin/data?resource=...` in browser before deployment.
- An accepted invite writes a real `trip_members` row with status `planning`; do not confuse trip-preparation status with membership. Organizer transfer checks actual membership and runs row-locked demotion/promotion/`trips.owner_id` update/audit in one transaction.
- The catalog editor hides legacy source/rights fields but preserves their database values. The inline photo preview/upload uses the existing secured `/api/admin/content/catalog/:id/photo` endpoint; no URL or licensing fields are exposed in the editor.
- `/api/admin/resources/grouped/audit` is superadmin-only and returns paginated groups by admin email; its child records contain *sanitized* JSON snapshot fields only. Never leak credential hashes, tokens or session metadata through audit UI.
- Operations navigation hides `rag-health`; the underlying RAG service and role-protected API are not removed.
- Run `node qa/verify-wave7-cms-cleanup.mjs` alongside prior Wave 6/5/4 suites, client/server type-check and build, and visual QA for native sidebar and photo editor. No financial/payment code or SQL migration should be touched by this change.

### Localization Wave 6 and calendar event taxonomy (2026-10-11)

- User-visible trip settings conflict errors, group-chat reaction accessibility labels,
  generated manual-calendar route stop prefixes, and Alesya onboarding fallback text
  must use the four language dictionaries rather than hardcoded Russian or English.
- Migrated calendar route points are synthetic `location_catalog` entries bearing
  `event-2024-*` IDs and `calendar-event` theme tags. They must **not** be
  classified as UNESCO Intangible Cultural Heritage. Migration 094 removes only
  erroneous intangible UNESCO taxonomy from these synthetic points, while
  preserving their IDs, coordinates, media, calendar routing and all CMS events.
  Real UNESCO catalog entries must retain their verified status.
- Inspect with `qa/sql/inspect-calendar-unesco.sql`; never bulk-remove UNESCO
  tags from the entire catalog or modify the 179 `cms.events` records to fix a
  catalog taxonomy error.
- Validate with `node qa/verify-localization-wave6.mjs`, the existing production
  QA, both TypeScript checks and both production builds before push.

### User-facing transactional localization — Wave 7A (2026-10-11)

For email verification/login, password reset, trip invitations and friend requests, use `server/src/lib/publicMessageCopy.ts`. Resolve recipient locale from `profile_json.language` if present; otherwise use the selected interface locale in the request's `Accept-Language` header. Do not translate user-generated trip names, personal messages, or alter invite token handling. Escape names/URLs in outbound HTML. The assistant fallback follows the language of the current message or selected interface. Readonly and group-invite links stay distinct; locale changes only their URL prefix, not tokens or permissions. PDF export has unresolved simplified-Chinese font coverage (Roboto VFS); do not claim it is fully localized until verified. QA: `node qa/verify-localization-wave7.mjs`.

## Localization Wave 7B (2026-10-11, prepared not deployed)

System trip reminders in `GET /notifications` are re-rendered on each read from authoritative calendar and trip data in the caller's `Accept-Language` locale (RU/BE/EN/ZH). Other stored notifications retain authored text; when the original reminder's source row is gone, fall back to the stored snapshot. NotificationCenter re-fetches on language switch. Reminder emails link to the saved recipient locale.

Chinese pdfmake exports require an authorized local TrueType file at `client/public/fonts/beltrip-cjk-regular.ttf`; the binary is not shipped with source patches. PDF rendering must fail with localized actionable text instead of silently emitting unsupported glyphs when it is absent. Do not download fonts from arbitrary third-party CDNs in the client. Maintain all three PDF export templates. Validate via `qa/verify-localization-wave7b.mjs`, QA runner, two typechecks and two builds before publication.


### Localization Waves 6B + 7C (2026-10-11, prepared for local review)

- User-facing API errors with an exact known system string are localized via `server/src/lib/publicApiLocalization.ts` on ordinary-user `/api/...` endpoints. Keep `code`, status and other fields unchanged. Never translate arbitrary server exceptions or user-written text.
- Alesya `/api/ai/route` returns four-language route summary and known localized place names from RAG `names` fields; do not fabricate localized descriptions not present in source data. Chat refuses out-of-scope questions on the user's selected language and includes locale in its system prompt.
- Friend-request, accepted-request and trip-invite notifications are relocalized at read-time from structured invitation records, without overwriting stored text or attempting to translate user chat messages.
- Chinese PDF remains dependent on an approved TrueType font in `client/public/fonts/beltrip-cjk-regular.ttf`. The optional user-controlled installation helper is `tools/install-beltrip-cjk-font.ps1`. No font binaries are distributed in the patch.
- Do not run migrations, stage, commit, push, or deploy automatically from installer. Run `qa/verify-localization-wave6b7c.mjs` and production QA, both type-check and both production builds on Windows before staging.


// Responsive foundation contract (2026-10-12)
// - Global AppShellNext sidebar is hidden through 1024px inclusive; compact
//   navigation AND More dialog must be available at 320–1024px.
// - Trip workspace sidebar becomes an accessible off-canvas dialog through
//   768px inclusive. The TripWorkspaceMobileContext breakpoint must match CSS.
// - Shared Modal/Drawer/compact navigation use useAccessibleOverlay for topmost
//   Escape/Tab trapping, body scroll locking and trigger focus restoration.
// - Preserve the other agent's map/route UI ownership: don't alter Leaflet or
//   trip-route blocks while fixing global responsive shell.
// - Run node qa/verify-responsive-foundation.mjs for every shared-shell change;
//   browser UX matrix: qa/e2e/responsive-foundation.spec.mjs with disposable
//   QA credentials (and QA_RESPONSIVE_TRIP_ID for trip navigation).
