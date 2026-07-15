# Alesya Architecture and Guardrails

Canonical contract for every agent changing Alesya, route generation, live services, calendar, budget, booking, or group chat. Update this file in the same commit whenever behavior changes.

## Product Contract

Alesya plans trips whose tourist POIs are inside Belarus. A trip may start/end anywhere and may contain foreign departure, return, transfer, or friend-pickup points. Foreign points are never treated as Belarus tourist attractions.

Alesya uses:

1. Current trip state: dates, people, interests, route, transport, budget, bookings, preferences, calendar, and recent group messages.
2. Canonical RAG/catalog data for stable Belarus POIs and descriptions.
3. Fresh web/provider search for volatile data: hotels, restaurants, cafes, fuel, pharmacies, tickets, schedules, prices, availability, and opening hours.
4. Deterministic policy, budget, scheduling, and action validation before any mutation.

Model output is advice, not truth. The application validates every executable action and never trusts model-provided coordinates, prices, or availability without an approved source.

## Surfaces and Endpoints

| Surface | Entry | Main endpoint | Purpose |
| --- | --- | --- | --- |
| Onboarding | `OnboardingAlesyaWidget`, route planning | `/api/ai/onboarding-route`, `/api/ai/route` | Pick verified Belarus POIs, adjust stops, build initial route |
| Group chat | `alesyaChatReply.ts` | `/api/ai/group-chat`, server `/trips/:id/messages/ai-reply` | Contextual answers, typed actions, shared persisted replies |
| Trip section | `TripAlesyaAssistant.tsx` | `/api/ai/group-chat` | Section-aware route/budget/booking/calendar help |
| Dashboard | `DashboardAlesyaWidget` | Alesya intent/scope APIs | Start planning and product help |
| Live services | Dynamic cards | `/api/ai/live-services` -> server `/api/rag/live-services` | Route-anchor web results for changing services |
| RAG | Next API helpers | server `/api/rag/context`, `/route-places`, `/transport` | Trip context, stable POIs, transport context, optional web enrichment |

## Canonical Pipeline

1. **Normalize/localize**: detect locale and last-message language. RU UI uses Russian labels, BYN, Yandex services, and no internal RAG terminology.
2. **Scope**: allow Belarus travel, product help, and foreign departure/return/pickup/transit. Reject foreign-only tourist itineraries and unrelated tasks.
3. **Intent**: route mutation, route advice, accommodation, food, transport, budget, activities/services, summary, help, greeting, or clarification.
4. **Deterministic command pass**: direct add/pickup commands resolve catalog/transit data before LLM. Bulk requests never auto-add more than one place.
5. **Load trip context**: server DB is source of truth. Budget `0` is preserved, not treated as missing.
6. **Retrieve data**:
   - Stable POIs: `location_catalog`/RAG.
   - Volatile services: fresh route-anchor search. Query first/middle/last route anchors, not one generic city.
   - Reject news, politics, social feeds, missing URLs, and type-irrelevant results.
7. **Budget guard**: total 0-5000 BYN. Estimate transport, lodging, food, tickets, and reserve for all people/days. Zero means free places/walking only unless user explicitly changes budget.
8. **Route/schedule guard**: logical geographic order, real active days, no filler hotels/restaurants after last active day, one meal slot per active day, lodging only before another active route day, valid chronological dates/times.
9. **Generate answer**: concise localized text, uncertainty labels, sources for changing facts. Never claim booking/purchase/availability.
10. **Build widgets**: only current trip, verified catalog, or fresh-source data. No demo restaurants, fake hotel prices, stock-photo implication, or dead buttons.
11. **Validate actions**: `alesyaPolicy.ts` validates type, payload, Belarus coordinates, dates, budget, transport, and mutation semantics.
12. **Execute/sync**: apply mutation, then sync route/calendar/budget and persist AI answer. Server-saved group reply + WebSocket is source of truth.
13. **Failure**: intent-specific clarification or explicit error. Never generic intro after a real request; never local-only success when group persistence fails.

## Action Contract

Supported: `add-stop`, `add-transit-stop`, `remove-stop`, `set-dates`, `set-budget`, `set-transport`, `set-departure`, `rebuild-route`.

- Tourist `add-stop`: exact resolved name + valid Belarus coordinates.
- Foreign point: `add-transit-stop` or `set-departure`; explicit pickup/transit semantics.
- Budget: integer 0-5000 BYN.
- Dates: valid ISO order, maximum 60 days.
- Transport: `walk|public|train|bus|car|mixed|flight`.
- Bulk mutation: suggest up to six verified candidates; user chooses exact place.
- Invalid/truncated action: no mutation; visible explanation.
- Structured API `actions` is preferred. Hidden HTML action blocks remain backward-compatible only.

## Live Data and Booking

- Hotels: fresh source first; catalog only as clearly labeled fallback. Booking link includes city, dates, guests, rooms. Never show an invented price.
- Food/cafes: fresh route-anchor results; dietary constraints stay in prompt/context. No static demo restaurant cards.
- Train/bus/flight: resolve city/station endpoints, reject same origin/destination, preserve dates/passengers. Cross-border trips may show flights; Belarus domestic trips do not by default.
- Car: no transport booking. Show full-route Yandex Maps and fuel/services along route.
- Sources: valid HTTP URL, relevant service type, no politics/news/social noise.

## Route, Calendar, Budget Invariants

- No repeated generic hotels/restaurants to fill unused dates.
- Empty future dates do not create cost. UI may invite user to add content or shorten trip.
- Generated service prompts marked `requiresUserChoice` are not confirmed bookings.
- No `[0,0]`, arbitrary Minsk fallback, or foreign coordinates for tourist POIs.
- Calendar cannot move transfer before its origin or make arrival precede departure.
- Route edits update calendar/budget; calendar edits update route when semantically valid.
- Return leg is required when departure/return setting requests a round trip.
- Estimates state uncertainty and source; planning prompts do not count as confirmed spend.

## Ownership

- `alesyaCore.ts`: identity, scope, localization, system contract.
- `alesyaPolicy.ts`: mutation and live-source safety policy.
- `alesyaDialogue.ts`, `alesyaChatReply.ts`: intent, orchestration, persistence/failure behavior.
- `alesyaActions.ts`: validated execution only.
- `alesyaWidgetBuilder.ts`: data-backed cards only.
- `tripLocationRouteSync.ts`: active-day route/service scheduling.
- `alesyaBudgetGuard.ts`: hard budget estimate/warnings.
- `bookingUrls.ts`: provider URL generation and endpoint normalization.
- `server/src/rag/*`: catalog/RAG, trip context, live search, transport data.

## Admin Catalog Mutation Contract

Payload `/admin` is the operational editor for `location_catalog`; it does not maintain a separate catalog copy. Admin updates must validate Belarus coordinate bounds, normalized category, price/entry fee, and URLs before writing. A successful catalog write triggers the authenticated RAG reindex endpoint. If reindexing times out or fails, the catalog row remains saved, the UI must show `pending`, and an administrator can retry; it must never report the RAG update as successful. Embeddings, chunk content, and cache payloads are never returned by admin resources.

## Required Tests Before Merge

Run:

```bash
cd client && npm run test:alesya && npm run type-check && npm run build
cd ../server && npm run type-check && npm run build
```

Manual/adversarial cases:

- 14-day/2-3 POI trip: no hotel stack after active route days.
- Budget 0: only free/walking plan; no paid cards.
- Moscow -> Belarus -> Moscow: foreign endpoints/transit, Belarus-only POIs, return leg, valid flight/train links.
- Same-city transport: no ticket offer.
- `@Алеся, добавь Мирский замок`: exact resolved stop applied.
- `@Алеся, добавь 20 дворцов`: suggestions/clarification, no bulk mutation/dead widget.
- `@Алеся, заберём друзей из Ташкента и Москвы`: confirmed transit points, not tourist POIs.
- Hotel/restaurant/fuel request: route-aware fresh sources, no politics/news, no fake prices/images.
- Provider/RAG failure: useful intent fallback or explicit retry, never placeholder intro.
- Two browsers in same trip: saved Alesya reply visible to both; persistence failure visible to sender.

## Change Log Template

Append for every Alesya change:

```text
Date/commit:
Changed files:
Invariant changed:
Migration/API compatibility:
Tests run:
Known tradeoff:
```

### 2026-07-10 hardening

- Added canonical action/source policy, structured API actions, zero-budget context preservation, route-anchor live search filtering, no mock card fallback, booking links with trip inputs, and sparse-long-trip accommodation guard.
- Added `npm run test:alesya` covering policy, booking URLs, and long-trip filler behavior.

### 2026-07-12 release QA hardening

- Changed `client/src/app/api/ai/group-chat/route.ts` so provider quota, billing, or timeout failures return a localized intent-specific, non-mutating answer instead of HTTP 502 or the generic introduction.
- Changed Yandex station resolution to support foreign departure/pickup/transit hubs while retaining Belarus-only tourist POIs. Exact city matches are ranked above substring matches, preventing `Minsk` from resolving to unrelated Russian settlements.
- Added real-provider QA for Google configuration, Yandex station lookup, and Moscow-Minsk flights. OpenRouter exhaustion is now a tested degraded mode.
- Invariant: a provider failure may reduce answer quality but must never invent data, report a successful mutation, or make the chat request fail.
- Known tradeoff: live generative answers still require funded OpenRouter quota; the deterministic fallback intentionally does not execute route mutations.

### 2026-07-15 Payload catalog administration

- Changed files: `client/src/app/api/admin/content/catalog/[id]/route.ts`, `client/src/app/api/admin/content/catalog/[id]/rag/route.ts`, `client/src/admin/resources.ts`, Payload admin UI.
- Invariant changed: canonical catalog editing now has one allowlisted administrator surface; coordinates, normalized categories, prices, and URLs are validated before mutation, followed by explicit RAG reindex.
- Migration/API compatibility: no catalog table migration and no data copy; `public.location_catalog` remains authoritative.
- Tests run: analytics/privacy, type-check/build, Alesya regression, and static QA are required before release.
- Known tradeoff: catalog save and RAG reindex are not one database transaction; failure is visible as `pending` and requires retry.

### 2026-07-15 production trip-schema compatibility

- Changed files: `server/migrations/024_trip_social_schema_compat.sql`, migration runner.
- Invariant changed: no product behavior changed; persisted trip creation state, route JSON, member state, and legacy route data are available on UUID-based production schemas where historical TEXT migrations cannot replay.
- Migration/API compatibility: append-only columns/tables; existing `trips.route` is copied only when `route_json` is empty, and no trip/member data is deleted.
- Tests run: server type-check/build, Alesya policy regression, production trip create/read/delete smoke.
- Known tradeoff: `024` repairs trip/social metadata; the additive UUID-compatible workspace tables are supplied separately by `025_trip_workspace_schema_compat.sql` for production databases where historical TEXT migrations cannot replay.

### 2026-07-15 UUID production baseline repair

- Changed files: `server/migrations/026_uuid_production_baseline.sql`, migration runner, internal Alesya ID configuration.
- Invariant changed: the internal Alesya account always uses a valid UUID; an invalid `INTERNAL_AI_USER_ID` falls back to the stable built-in UUID so saved group replies cannot fail their production foreign key.
- Migration/API compatibility: the append-only UUID baseline creates missing news/tasks/escort/audit/admin surfaces, then marks every incompatible historical TEXT migration numbered through `021` as satisfied, including stale runtime-only filenames. Existing trip and user rows are not rewritten except to reconcile trip currency with persisted onboarding state. Route backfill resolves stored-photo state from `location_catalog_photos`.
- Tests run: server type-check/build, Alesya regression, production schema inventory, and persisted route/calendar/budget backfill.
- Known tradeoff: fresh databases still replay the original migration history; the baseline path is selected only when `users.id` is UUID.

### 2026-07-15 calendar event ID compatibility

- Changed files: `server/migrations/027_calendar_event_id_compat.sql`, migration runner.
- Invariant changed: route/calendar synchronization may persist deterministic `cal-stop-*`, `cal-leg-*`, `cal-booking-*`, and `local-route-*` event IDs on UUID production databases.
- Migration/API compatibility: only the calendar event primary-key representation changes to TEXT; existing UUID IDs are preserved losslessly and trip/booking foreign keys remain UUID.
- Tests run: server type-check/build and production route/calendar backfill.
- Known tradeoff: none; both UUID-shaped and deterministic string IDs remain valid text keys.

### 2026-07-15 HCNSEC AI fallback

- Changed files: `client/src/lib/aiProvider.ts`, `client/.env.example`, `client/scripts/test-ai-provider.ts`.
- Invariant changed: Alesya chat/classification/route calls now try configured AI providers in order: OpenRouter, HCNSEC DeepSeek V4 Flash, then Groq. HTTP or network failure on an earlier provider falls through to the next provider before returning degraded behavior.
- Migration/API compatibility: no database migration; adds optional `HCNSEC_API_KEY`, `HCNSEC_BASE_URL`, and `HCNSEC_MODEL` env names.
- Tests run: client `test:ai-provider`, client `test:alesya`, client `type-check`, client build, server type-check/build, and production smoke.
- Known tradeoff: provider fallback improves model availability, but executable trip mutations still depend on deterministic validators and persistence checks.
