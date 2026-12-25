# Trips

## Trip workspace

Owns discussion, route, locations, budget, calendar, tasks, settings, members, and cross-section synchronization. Server DB is source of truth. `free-day` route placeholders are protected and are never removable or exposed to external-map actions. Canonical attraction stops remove their catalog selection; generated service/custom stops such as restaurant/accommodation/user-choice rows may be removed directly from the persisted route without deleting a catalog selection. After direct route edits, adjacent legs and the calendar must be rebuilt/persisted together. Short route legs (up to roughly 2 km) may auto-select or offer walking inside route construction without changing the trip-wide preferred transport. An empty route uses a dedicated compact empty state and must not expose route-level external-map actions until at least one real stop exists. Booking is no longer a user-facing section; legacy booking tables/endpoints remain read-compatible until a separate data-retention decision.

Activity selections keep immutable attribution and revisioned audit; retained bulk selections are never recreated. Budget allocations use stable memberships and exact server arithmetic. Linked estimates are idempotent planning rows, never payment actions. Primary migrations: `037` and `038`.

## Public read-only sharing

Trip route sharing is distinct from group invitations. `POST /api/trips/:tripId/share-link` creates a random 30-day public viewing token whose SHA-256 hash is stored in `trip_readonly_share_links` (migration `047_trip_readonly_share_links.sql`). `GET /api/trips/shared/:token` is the only unauthenticated trip-share read and returns a deliberately sanitized route/calendar snapshot: no member list, emails, chat, budget, organizer notes, tasks, invitation capability, or mutation endpoint. Public `/shared-trip/:token` is `noindex` and exposes no edit controls. QR codes and generic route sharing use this read-only link; group invitation QR codes continue to use the separate invite-token lifecycle. Never substitute one token type for the other.

Primary files: `server/src/trips/shareService.ts`, `server/src/trips/routes/index.ts`, migration `047`, `client/src/components/pages/SharedTripView.tsx`, `client/src/components/QRModal.tsx`, and `client/src/lib/pdfExport.ts`.

## Public guest planner

Owns the anonymous localized `/planner` preview and authenticated `/planner/import` confirmation, the narrow `/api/guest-planner/catalog|preview|import` facade, and session-only guest draft recovery. Anonymous preview never creates a user, trip, membership, route, or budget row. Canonical Belarus POIs are revalidated server-side with a hard five-place limit; foreign departure is transit-only. Route metrics come only from the configured OSRM response and degrade to a textual itinerary with null geometry, distance, and duration when geocoding or routing is unavailable. Import requires authentication, explicit confirmation, and an unexpired HMAC-signed draft; the draft UUID plus a transaction advisory lock makes retry/concurrent import create at most one trip. This subsystem must not reuse or change authorized onboarding, Alesya informational-guide, booking, or budget-ledger behavior. No database migration is required.

Primary files: `client/src/components/guest-planner/*`, `client/src/lib/guestPlanner.ts`, `server/src/guestPlanner/*`, and `qa/e2e/guest-planner.spec.mjs`.

## Participant transport and shared map

Trip Workspace owns per-member departure/return/transit plans at `/api/trips/:tripId/participant-transport`. Migration `033_participant_transport_routes.sql` gives accepted memberships stable IDs and stores one versioned travel plan per current membership; append-only repair `034_participant_membership_id_insert_compat.sql` populates that ID for every legacy/current membership insert path. Membership removal cascades the plan so it disappears from reads, realtime, and map layers. Members edit only their own plan, organizers may coordinate any accepted member plan, curators read only, and outsiders have no access. Foreign origin/return/transit is allowed after geocoding; the participant destination is a geocoded Belarus city/place and is not required to be a tourist-attraction stop. Domestic Belarus flights remain hidden by default and car actions are navigation/fuel only, never booking.

Participant transport ETA is deterministic and timetable-independent. Car, bus, transit, walk, flight, and train use distinct local estimation models; train prefers the small Belarus rail graph and falls back to a rail-distance model. OSRM may be used best-effort for car/walk geometry but never controls the displayed participant ETA. All such ETA/distance values are visibly approximate and must not be described as a real train/bus schedule. The plan-level duration/distance describes the outbound arrival journey; return travel remains explicit in per-leg data. Manual participant transport cost is nullable, belongs only to that membership, and is projected into the individual budget estimate immediately (with budget load as self-healing fallback).

The authenticated route screen uses participant plans instead of the legacy shared onboarding departure as the source of arrival/departure. The shared map renders each participant route separately with stable color/toggles/text alternative. Shared itinerary legs inside Belarus are a different concept: their displayed/persisted ETA also uses the local per-mode estimator, while external routing may be used only for visual geometry. Alesya receives participant transport plans plus the requesting user identity and must keep those plans separate from shared itinerary legs.

Primary files: `server/src/trips/participantTransport.ts`, `server/src/trips/transportEstimator.ts`, `server/src/trips/routes/participantTransport.ts`, migration `033`, `client/src/lib/transportEstimator.ts`, `client/src/components/trip-workspace/TripRouteView.tsx`, `TripRouteMap.tsx`, and `client/src/types/participantTransport.ts`.

## Groups, invitations and curators

Trip Workspace owns the organizer/member permission matrix, eight-person capacity, invite lifecycle, group close/archive state, and realtime access revocation. Exactly one organizer is the trip owner. Active pending invitations reserve capacity until accept, revoke, decline, or expiry; invite acceptance rechecks capacity under a trip-row lock. Only opaque random invite tokens leave the server and only their SHA-256 hashes are persisted. The legacy join-by-trip-id path fails closed.

Curators are separate, time-bounded admin assignments rather than members. They see only actively assigned trips and may read trip/chat/route/calendar/budget plus post visibly attributed chat advice. They cannot invite, manage members, mutate planning data, enumerate trips, or inherit profile/friend/payment access. Closing or archiving keeps authorized history read-only and revokes pending invitations. Migration `031_group_roles_curator_invites.sql` is append-only and preserves legacy memberships/invites, including over-capacity groups, while blocking new joins above the limit.

Primary files: `server/src/trips/access.ts`, `server/src/trips/groupService.ts`, `server/src/trips/routes/members.ts`, `server/src/ws/*`, `client/src/components/JoinTripClient.tsx`, group workspace components, and the Payload curator operations route.

## Integrity safeguards

- Calendar upsert IDs are globally unique but writes are **trip-scoped**. A foreign trip's event ID must produce a conflict without changing any row. Batch upserts must roll back atomically if any ID belongs to another trip.
- Only the trusted Next AI service, carrying `SERVICE_TOKEN` **and the actual user's bearer token**, may persist an AI-authored chat message through `/api/internal/trips/:tripId/messages/ai`. The browser route `/trips/:tripId/messages/ai-reply` rejects all posts; never restore browser-supplied AI author attribution. Failure to persist cannot appear as a saved AI message in the UI.
- `trips.start_date`/`end_date` are authoritative after onboarding. Settings saves also synchronize the `travelDates` creation-state snapshot and regenerate the route-derived calendar only when dates actually change; shortening dates that would strand stops or manually scheduled events returns HTTP 409, never silently drops/relocates them.
- Route leg metadata (`segments_json`, booked booking IDs, mode) belongs only to its exact ordered `(from_stop_id,to_stop_id)` pair; don't reuse old legs based on array positions after reordering.
- Confirmed bookings require a positive real amount; pending zero-amount drafts are allowed, negative amounts/refunds need a dedicated workflow. Payer and participants must be trip members; members cannot record another member as payer.
- Chat pagination uses a base64url cursor of `{t: ISO timestamp, id: message ID}` with stable PostgreSQL `(created_at,id)` descending order.
- Poll creation/voting follows the same paid-plan gate as other group chat actions. Revisit only if product explicitly chooses a separate free-poll entitlement.
- Regression: `npm run qa:db`, `npm run qa:api`, `npm run qa:e2e`.

## Route and creation state

- Full `PUT /trips/:tripId/route` validates every leg endpoint against stop IDs in the same submitted graph; stop IDs must be unique. Foreign or dangling stop IDs are rejected with 400 *before* route deletion. Route replacement obtains a `trips` row `FOR UPDATE` lock inside its PostgreSQL transaction, serializing full replacements for the same trip. This prevents interleaved DELETE/INSERT; it does **not** implement stale-client revision conflict detection.
- `PATCH /trips/:tripId/creation` merges against the latest state inside a row-locked transaction, protecting independent simultaneous partial edits. Lazy initial-state creation uses compare-and-set to avoid overwriting state saved by another request. Existing full `PUT` still needs revision-precondition design for stale snapshots.
- Authenticated `/trips/:tripId/workspace` hides SQL/internal exceptions behind sanitized section errors; details remain server-side. Responses use `private, no-store`.
- Regression: `npm --prefix server run test:route`, `npm run qa:db`, `npm run qa:api`.

## Responsive shell

- The global sidebar is hidden up to and including 1024px; the compact navigation and the More dialog must be available from 320px to 1024px.
- The trip sidebar becomes an accessible off-canvas dialog up to and including 768px. The breakpoint of `TripWorkspaceMobileContext` must match the CSS.
- Shared modal, drawer and compact navigation use `useAccessibleOverlay`: the topmost one owns Escape and Tab, locks body scroll and returns focus to its trigger.
- Browser matrix: `qa/e2e/responsive-foundation.spec.mjs`, `qa/e2e/trip-workspace-responsive.spec.mjs`.
