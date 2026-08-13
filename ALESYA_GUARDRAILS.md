# Alesya Architecture and Guardrails

Canonical contract for every agent changing Alesya, route generation, live services, calendar, budget, or group chat. Update this file in the same commit whenever behavior changes.

## Product Contract

Alesya plans trips whose tourist POIs are inside Belarus. A trip may start/end anywhere and may contain foreign departure, return, transfer, or friend-pickup points. Foreign points are never treated as Belarus tourist attractions.

Alesya uses:

1. Current trip state: dates, people, interests, route, transport, budget, preferences, calendar, and recent group messages. Legacy booking data may be read for compatibility but has no user-facing section.
2. Canonical RAG/catalog data for stable Belarus POIs and descriptions.
3. Fresh web/provider search for volatile data: hotels, restaurants, cafes, fuel, pharmacies, tickets, schedules, prices, availability, and opening hours.
4. Deterministic policy, budget, scheduling, and action validation before any mutation.
5. OpenRouter as the only model API for chat, classification, route generation, validation, enrichment, and optional embeddings. Requests name one exact model and disable model/provider fallbacks; OpenRouter failure degrades to deterministic non-mutating behavior rather than another AI service.

Model output is advice, not truth. The application validates every executable action and never trusts model-provided coordinates, prices, or availability without an approved source.

## Surfaces and Endpoints

| Surface | Entry | Main endpoint | Purpose |
| --- | --- | --- | --- |
| Onboarding | Route planning | `/api/ai/onboarding-route`, `/api/ai/route` | Pick verified Belarus tourist POIs and build the initial visit-only route; there is no step-7 chat input |
| Group chat | `alesyaChatReply.ts` | `/api/ai/group-chat`, server `/trips/:id/messages/ai-reply` | Contextual answers, typed actions, shared persisted replies |
| Trip AI guide | `TripAlesyaAssistant.tsx` at `/dashboard/trip/:id/assistant` | `/api/ai/group-chat` | Dedicated full-height Alesya conversation; answers ordinary questions and uses trip context when relevant |
| Live services | Dynamic cards | `/api/ai/live-services` -> server `/api/rag/live-services` | Route-anchor web results for changing services |
| RAG | Next API helpers | server `/api/rag/context`, `/route-places`, `/transport` | Trip context, stable POIs, transport context, optional web enrichment |

## Canonical Pipeline

1. **Normalize/localize**: detect locale and last-message language. RU UI uses Russian labels, BYN, Yandex services, and no internal RAG terminology.
2. **Scope**: group surfaces allow Belarus travel, product help, and foreign departure/return/pickup/transit. The dedicated trip AI guide also answers ordinary questions; ambiguous mutation requests receive one clarification before any action.
3. **Intent**: route mutation, route advice, accommodation, food, transport, budget, activities/services, summary, help, greeting, or clarification.
4. **Deterministic command pass**: direct add/place/mark/pickup commands resolve catalog/transit data before LLM. A named Belarus place that is absent from the catalog may use the server-side Belarus-restricted geocoder; only a validated provider hit may become an action. Up to four explicitly named, exactly resolved Belarus places may be added in one request; vague bulk requests remain suggestions only.
5. **Load trip context**: server DB is source of truth. Budget `0` is preserved, not treated as missing.
6. **Retrieve data**:
   - Stable POIs: `location_catalog`/RAG.
   - Volatile services: fresh route-anchor search. Query first/middle/last route anchors, not one generic city.
   - Reject news, politics, social feeds, missing URLs, and type-irrelevant results.
7. **Budget guard**: total 0-1,000,000 BYN. Estimate transport, lodging, food, activities, and reserve for all people/days. Zero means free places/walking only unless user explicitly changes budget.
8. **Route/schedule guard**: logical geographic order, real active days, no filler hotels/restaurants after last active day, one meal slot per active day, lodging only before another active route day, valid chronological dates/times.
9. **Generate answer**: concise localized text and uncertainty labels. Sources for changing facts are retrieved and validated internally but are not rendered as a separate message/footer. Never claim booking/purchase/availability.
10. **Build widgets**: only current trip, verified catalog, or fresh-source data. The trip AI guide is direct conversation without quick-prompt, source, or restaurant-pick cards. No demo restaurants, fake hotel prices, stock-photo implication, or dead buttons.
11. **Validate actions**: `alesyaPolicy.ts` validates type, payload, Belarus coordinates, dates, budget, transport, and mutation semantics.
12. **Execute/sync**: apply mutation, then sync route/calendar/budget and persist AI answer. Server-saved group reply + WebSocket is source of truth.
13. **Failure**: intent-specific clarification or explicit error. Never generic intro after a real request; never local-only success when group persistence fails.

## Action Contract

Supported: `add-stop`, `add-transit-stop`, `remove-stop`, `set-dates`, `set-budget`, `set-transport`, `set-departure`, `rebuild-route`.

- Tourist `add-stop`: exact resolved name + valid Belarus coordinates.
- Foreign point: `add-transit-stop` or `set-departure`; explicit pickup/transit semantics.
- Budget: integer 0-1,000,000 BYN.
- Dates: valid ISO order, maximum 60 days.
- Transport: `walk|public|train|bus|car|mixed|flight`.
- Bulk mutation: add at most four explicitly named and exactly resolved places; otherwise suggest up to six verified candidates and ask the user to choose.
- Invalid/truncated action: no mutation; visible explanation.
- Structured API `actions` is preferred. Hidden HTML action blocks remain backward-compatible only.

## Live Service Research

- Hotels: fresh source first; catalog only as clearly labeled fallback. Search inputs include city, dates, guests, and rooms. Never show an invented price or an in-app booking claim.
- Food/cafes: fresh route-anchor results; dietary constraints stay in prompt/context. No static demo restaurant cards.
- Onboarding step 7 contains tourist visit points only. Food/lodging controls and the Alesya message field are absent; accommodation and meal needs remain deterministic budget estimates and can be researched later from the trip AI guide.
- Train/bus/flight: resolve city/station endpoints, reject same origin/destination, preserve dates/passengers. Cross-border trips may show flights; Belarus domestic trips do not by default.
- Car: show full-route Yandex Maps and fuel/services along route.
- Internal sources: valid HTTP URL, relevant service type, no politics/news/social noise; do not expose a standalone source block in the conversation.

## 2026-08-12 Trip AI Guide Simplification

- The trip AI guide sends every user question through the contextual group-chat/RAG pipeline; it no longer falls back to section keyword buttons for non-travel wording.
- The dedicated guide page contains one compact localized “personal guide” heading and the conversation: no context label, spotlight toolbar, quick prompts, source card/footer, restaurant-pick card, or connection-waiting pill.
- The dedicated guide occupies all available workspace height, accepts ordinary questions, and asks one short clarification before a mutation whose target is unclear.
- Source retrieval remains part of answer grounding and dynamic-data safety, but sources are not emitted as user-visible chat content.

## Route, Calendar, Budget Invariants

- No repeated generic hotels/restaurants to fill unused dates.
- Empty future dates do not create cost. UI may invite user to add content or shorten trip.
- Generated service prompts marked `requiresUserChoice` are not confirmed bookings.
- Onboarding routes disable synthetic and selected food/lodging stops. Step 7 clears legacy `servicePlaceIds`/`selectedServiceStops` before materialization so only tourist visit points appear on its map and in the new trip.
- No `[0,0]`, arbitrary Minsk fallback, or foreign coordinates for tourist POIs.
- Calendar cannot move transfer before its origin or make arrival precede departure.
- Route edits update calendar/budget; calendar edits update route when semantically valid.
- Calendar reorder writes are bounded and batched; one logical edit emits one synchronization broadcast. Generated locations are spread across the selected trip range while travel and visit durations remain within each day.
- Return leg is required when departure/return setting requests a round trip.
- Estimates state uncertainty and source; planning prompts do not count as confirmed spend.
- After onboarding, route-backed costs plus deterministic lodging, food, transport, and reserve estimates populate the budget as explicitly estimated `configured-fallback` rows when no sourced cost exists.
- Per-participant travel plans are separate from the canonical tourist route and budget ledger. Their destination references a persisted Belarus route stop; foreign origin, return, and transit points require provider geocoding. Member plans are versioned, source/freshness-labelled, and broadcast after persistence. Unavailable provider geometry is a dotted semantic connector plus text, never a confirmed straight-line road or invented distance. Domestic flights remain hidden by default and car actions are navigation/fuel only.

## 2026-07-29 Workspace Simplification and Scheduling Repair

- Alesya is exposed as a dedicated current-trip section at `/dashboard/trip/:id/assistant`; the personal dashboard no longer contains an Alesya navigation item.
- Raised the validated Alesya and trip budget ceiling from 5,000 to 1,000,000 BYN.
- Removed the user-facing booking section and booking action links. Legacy booking persistence remains read-compatible and must not be deleted as part of UI cleanup.
- Calendar drag/reorder now uses the bounded batch event endpoint, updates translation keys during conflict resolution, and performs a single route synchronization after the batch succeeds.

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

### 2026-07-15 HCNSEC AI fallback (historical, superseded)

- Changed files: `client/src/lib/aiProvider.ts`, `client/.env.example`, `client/scripts/test-ai-provider.ts`.
- Invariant changed: Alesya chat/classification/route calls now try configured AI providers in order: OpenRouter, HCNSEC DeepSeek V4 Flash, then Groq. HTTP or network failure on an earlier provider falls through to the next provider before returning degraded behavior.
- Migration/API compatibility: no database migration; adds optional `HCNSEC_API_KEY`, `HCNSEC_BASE_URL`, and `HCNSEC_MODEL` env names.
- Tests run: client `test:ai-provider`, client `test:alesya`, client `type-check`, client build, server type-check/build, and production smoke.
- Known tradeoff: provider fallback improves model availability, but executable trip mutations still depend on deterministic validators and persistence checks.

### 2026-07-29 OpenRouter-only AI contract

- Changed files: client/server AI providers, OpenRouter embedding adapter, provider tests, env examples, and the legacy client AI wrapper filename.
- Invariant changed: every model request uses only `https://openrouter.ai/api/v1/*` with one exact model ID. Groq, HCNSEC, direct OpenAI, and cross-model/provider fallbacks are removed. OpenRouter routing uses `allow_fallbacks: false`, `require_parameters: true`, and `data_collection: deny`; provider failure reaches the existing safe non-mutating degradation path.
- Model: `google/gemini-3.1-flash-lite` is the default for chat, classification, routes, and validation; task-specific `OPENROUTER_MODEL_*` overrides remain supported.
- Migration/API compatibility: no public API change. Migration `028_route_legs_transit_mode.sql` extends the existing route-leg check constraint with internal `transit`, allowing the already-supported user transport mode `mixed` to persist and backfill without rewriting rows. `GROQ_*`, `HCNSEC_*`, `GEMINI_API_KEY`, and direct `OPENAI_API_KEY` are no longer part of the Alesya runtime contract.
- Tests run: client/server AI-provider unit checks, Alesya policy regression, client/server type-check/build, i18n, `qa:static` 10/10, local provider QA 5/5 with email delivery intentionally skipped, and authenticated OpenRouter JSON smoke requests through both the raw API and the server adapter.
- Known tradeoff: an OpenRouter or selected-model outage reduces generative quality immediately because no external model service is allowed to take over.

### 2026-07-31 isolated local QA provider contract

- Local QA uses a deterministic OpenRouter-compatible fake and explicitly blanks every real model/provider credential in child processes. Live-provider smoke remains a separate opt-in action and is never part of the deterministic fixture gate.
- The fake endpoint override is honored only for `APP_ENV=qa` and only for loopback HTTP. Production and ordinary development ignore `OPENROUTER_BASE_URL` and continue to use the official OpenRouter endpoint; the local fixture token is not a real credential.
- `APP_ENV=qa` with `QA_DISABLE_EXTERNAL_STARTUP_TASKS=true` suppresses only startup RAG indexing and catalog-photo network synchronization. It does not change retrieval, model routing, action validation, persistence, or any production/development behavior.
- The QA fake is evidence for request/response wiring and safe degradation only; it is never presented as live availability, price, source, or route evidence.

### 2026-07-29 four-locale public responses

- Changed files: Alesya localization helpers, group-chat and streaming-chat fallbacks, onboarding route messages, widget labels, and public locale dictionaries.
- Invariant changed: Alesya detects and answers in Russian, official Belarusian, English, or Simplified Chinese. Provider-failure, scope-protection, budget-risk, live-source, and route-mutation messages use the selected/detected language without changing validation, persistence, provider, or Belarus-scope rules.
- Migration/API compatibility: no endpoint, payload, database, action, or provider contract changed. User, CMS, and provider text remains in its source language when no curated translation exists.
- Tests run: client i18n, Alesya policy regression, type-check/build, and localized route-switch browser QA are required.
- Known tradeoff: runtime machine translation is intentionally absent; only application-owned Alesya copy and curated stable-ID catalog content are localized.

### 2026-07-29 onboarding service selection and map stability

- Changed files: onboarding route planning/state, route materialization, service-place lookup, trip route map, `POST /api/places/lodging`, Alesya policy tests, and `docs/ai-and-onboarding-cost-audit.md`.
- Invariant changed: step-7 food and lodging lookups run only after the corresponding user action. Food comes from the canonical `location_catalog` food category; lodging comes from named OSM Overpass results through a same-origin server proxy. Only selected real places enter the route, can be removed individually, and no missing source price is invented. Parent renders that do not change stop geometry must not restart route geometry loading.
- Migration/API compatibility: no database migration. Persisted creation state gains an additive `selectedServiceStops` JSON field. Legacy drafts without the field retain materialization-time service lookup compatibility; new drafts explicitly store an empty selection. The new internal `POST /api/places/lodging` route accepts only bounded Belarus coordinates.
- Tests run: client Alesya policy regression, i18n, type-check/build, server type-check/build, static QA, and desktop/mobile browser QA of select/remove behavior and map stability.
- Known tradeoff: catalog food is stable canonical data rather than live opening/availability data; Overpass lodging does not supply price or booking availability, so those values remain absent.

### 2026-07-29 visit-only onboarding and trip AI guide

- Changed files: personal and trip navigation, trip Alesya context/view, onboarding route planning/summary/budget, route map styling, and budget synchronization.
- Invariant changed: the personal dashboard no longer exposes Alesya. Each trip has a dedicated localized AI-guide section. Step 7 has only tourist visit points and no Alesya input, food, or lodging controls; legacy service selections are cleared before trip materialization. Lodging and meal costs remain estimated budget rows rather than route stops.
- Migration/API compatibility: no database migration or public endpoint change. Existing service-selection fields and `/api/places/lodging` remain read-compatible but are no longer populated by this onboarding UI.
- Tests run: client/server type-check, client i18n, Alesya regression, builds, static QA, and desktop/mobile browser smoke are required.
- Known tradeoff: users add or research hotels/restaurants after onboarding through trip surfaces; step 7 intentionally does not capture them.

### 2026-07-31 catalog publication and rights boundary

- Changed files: catalog lifecycle/provenance migration and seed, public catalog/guest reads, stored-photo importer, RAG catalog indexing/retrieval, catalog widgets, and catalog admin moderation.
- Invariant changed: Alesya and RAG can retrieve only active published catalog rows. Ratings require safe source/scale/count metadata; current price/opening-hour claims require provenance; internal source references and supplier fields are never embedded or returned publicly. Catalog images have no generic fallback and are available only after explicit rights approval.
- Live-data boundary: accommodation results come only from the existing live-service path. Provider timeout/empty result yields an empty localized degraded widget; catalog hotels/agro-estates are never presented as current accommodation offers or partner inventory.
- Migration/API compatibility: append-only migrations `035_catalog_content_rights.sql` and `036_catalog_nullable_rating_compat.sql`; migration 036 removes the legacy rating `NOT NULL` constraint so unknown ratings can remain null. Public catalog payloads make rating, price, duration, hours, and image nullable and add provenance/freshness metadata. No Alesya mutation, provider, booking, budget, route, calendar, or persistence endpoint changes.
- Tests required: server/client catalog contracts, `catalog:validate`, Alesya regression, four-locale parity, server/client type-check/build, isolated API catalog checks, and catalog browser matrix.

### 2026-07-31 group and curator chat boundary

- Group chat authorization now uses the central trip capability matrix. Organizer and member messages retain normal collaboration behavior; an actively assigned curator may read chat and post advice only for that assignment.
- Curator messages persist `author_role=curator`, are broadcast through the shared server-backed chat, and render with a visible curator attribution. Local-only curator success is forbidden.
- Curators cannot invoke route, calendar, budget, membership, invitation, or group-lifecycle mutations. Closing or archiving a group blocks all chat writes while keeping authorized history readable.
- Removing a member or curator disconnects matching trip WebSocket subscriptions; every WebSocket message is also reauthorized. A periodic authorization check is the fallback when the internal immediate-revocation callback is unavailable.
- Migration/API compatibility: append-only migration `031_group_roles_curator_invites.sql` adds group access tables and migration `032_group_chat_author_role.sql` adds persisted message author roles. Existing messages default to member attribution; AI messages continue to be identified by their message type.
- Tests required: group contract/integration checks, client/server type-check and build, Alesya regression, isolated API, and invite/member/curator browser checks.

### 2026-08-01 participant transport and shared map

- Changed files: migration `033_participant_transport_routes.sql`, participant transport service/API/types, Trip Route participant editor, shared Leaflet layers, WebSocket refresh, four locale dictionaries, and focused contract test.
- Invariant changed: every accepted member may have one persisted origin/return/transit plan with verified semantic points, time-bounded provider evidence, stable accessible line styling, revision conflicts, and role-scoped mutation. Foreign endpoints remain transport-only; the arrival POI stays inside Belarus.
- Migration/API compatibility: append-only migrations `033` (membership ID and plan table) and `034` (automatic ID population for every existing membership insert path); new `/api/trips/:tripId/participant-transport` endpoints. Existing route/calendar/budget payloads are unchanged. Removing membership cascades its plan.
- Tests run: focused participant transport contract plus server/client type-check are required for this constrained package run.
- Known tradeoff: Yandex schedules do not provide trustworthy route geometry for every train/bus/flight. Those legs remain textual/dotted when geometry is absent; no straight connector is presented as a confirmed road and no unsourced ticket price is stored.

### 2026-08-01 activity attribution and participant budgets

- Alesya-added catalog activities persist `source=alesya` with the stable internal Alesya user as immutable author. Later reorder or schedule edits update revision/editor metadata without replacing original attribution.
- Route, calendar, and budget refresh only after the committed activity transaction and one aggregate realtime event. Published Belarus catalog validation remains mandatory before persistence.
- Budget allocations are deterministic server output in minor units. Linked activity fees and participant-transport projections use stable source keys and cannot duplicate totals on retry; nullable/expired provider costs never become invented expenses.
- The budget ledger is planning/accounting only. No payment, settlement, checkout, or false successful mutation claim is introduced.
- Compatibility: append-only migrations `037_activity_selection_attribution.sql` and `038_individual_budget_allocations.sql`; existing location bulk writes and basic expense payloads remain accepted.
- Focused verification: `cd server && npm run test:activity-budget` covers Alesya/user attribution, migration/audit markers, canonical split policies, minor-unit rounding, and invalid allocation totals.

### 2026-08-13 validated place fallback and conversation continuity

- Direct named-place additions still prefer the published catalog/RAG record. On a catalog miss they may call the existing server geocoder, which is restricted to Belarus and rejects invalid/out-of-scope coordinates before an `add-stop` action is executed.
- The dedicated trip guide passes recent turns into the same contextual pipeline, so a short confirmation such as “да, хочу” can complete the immediately preceding unambiguous proposal.
- Repeated self-introductions, raw action/provider errors, and malformed visible Markdown are removed from user-facing replies. Failures remain explicit but use localized product language.
- No endpoint, provider, environment variable, or payload contract changed. Append-only migration `040_catalog_source_reference_compat.sql` restores two nullable provenance columns on partial legacy/local schemas.
