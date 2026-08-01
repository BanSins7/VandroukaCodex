# Participant Transport and Shared Map Design

## Scope and ownership

Prompt 11 is owned by Trip Workspace. It adds participant-specific travel plans and shared-map overlays without changing the canonical tourist route, calendar ordering, or budget ledger. Transport/provider code supplies verified places, route geometry, freshness metadata, and safe degraded states.

Package 12 may consume the read-only transport-cost projection. Package 13 remains responsible for document/share export formats. Existing Belarus POI scope and semantic marker colors remain unchanged.

## Data model

Migration `033_participant_transport_routes.sql` adds a stable membership identifier to `trip_members` and a one-plan-per-membership table. A plan stores verified semantic origin, destination, optional transit points, outbound/return datetimes, mode, provider metadata, estimates, accessible color key, status, revision, and semantic legs. Membership deletion cascades to the plan so removed participants disappear from reads and maps.

Provider availability is time-bounded. Missing or expired evidence yields `stale`/`unavailable`, never a bookable action or invented distance, price, or schedule.

## API and permissions

Authenticated trip endpoints list visible plans, geocode travel endpoints, and create/update a plan with optimistic revision checks. Members may mutate only their own plan. Organizers may mutate any current member plan as an explicit coordination policy. Curators have read-only access and outsiders have no access. Closed or archived groups are read-only.

Destination POIs are resolved from the persisted trip route and must be inside Belarus. Foreign origin, return, and transit points are allowed when provider-geocoded. Domestic Belarus flights are rejected by default. Car plans expose route/fuel navigation only, never booking.

Successful updates are transactional and broadcast a dedicated WebSocket event. Concurrent stale revisions return HTTP 409.

## Client and map

The route workspace loads participant plans alongside the canonical route. A responsive participant transport panel lets authorized users select a participant, verified origin/return, route destination, transit points, datetimes, and mode. Missing verification has an actionable error.

Participant legs render as a separate map layer. Each participant has a stable accessible color plus a distinct dash pattern/width and text label. The legend exposes name, mode, and status, includes layer toggles, remains keyboard readable, and has a text itinerary alternative. Canonical markers keep blue attractions, orange accommodation, red food, and black origin.

Provider failure renders dotted unavailable connectors and text; it is never presented as confirmed road geometry. Yandex route links contain all currently visible valid semantic points.

## Focused verification

Only three commands are used for this package:

1. Participant transport contract/integration test covering roles, validation, revision conflict, freshness, modes, removal, costs, and map-style invariants.
2. Server TypeScript type-check.
3. Client TypeScript type-check.

Full build, provider, release, and browser matrices remain unexecuted by explicit user request to minimize time and token use.
