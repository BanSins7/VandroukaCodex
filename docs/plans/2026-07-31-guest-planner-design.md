# Public Guest Planner Design

Date: 2026-07-31
Package: `04_PUBLIC_GUEST_PLANNER.md`

## Ownership and boundaries

The new Guest Planner subsystem owns the public `/planner` and `/planner/import`
routes, its client-only draft state, a narrow Express facade under
`/api/guest-planner`, and package-specific API/browser tests.

It does not change authenticated onboarding, group roles, the shared-trip budget
ledger, Alesya actions, booking, payments, or existing SQL migrations.

## Architecture

The browser collects departure, Belarus destination/region, dates, travelers,
budget, interests, and up to five canonical catalog IDs. A bounded public API
returns only planner-safe catalog fields and creates a route preview after
reloading every selected POI from `location_catalog` and validating Belarus
bounds.

The route provider is OSRM. A successful response includes geometry, estimated
distance/duration, provider attribution, and an update timestamp. A timeout,
empty response, or invalid geometry returns the canonical ordered POI list with
an explicit degraded state and no line or fabricated metrics.

The validated preview is serialized into a versioned, expiring, HMAC-signed
draft token. The token is stored only in `sessionStorage`; it is never placed in
the URL, cookies, analytics, or an anonymous database row. The signing key is
domain-separated from the existing server JWT secret.

## Conversion and import

“Save route” stores the signed draft locally and navigates to a locale-aware
authentication URL whose `redirect` value is the fixed local
`/planner/import` route. Existing safe redirect validation remains authoritative.

After authentication/profile completion, `/planner/import` validates the local
envelope and asks for explicit confirmation. The authenticated import endpoint
verifies signature, expiry, size, schema, catalog membership, coordinates, and
the five-POI cap again. It uses the draft UUID as the trip ID and creates the
trip, organizer membership, creation state, selected locations, and workspace
route in one transaction. Repeating the same confirmed import for the same user
returns the existing trip; a collision belonging to another user is rejected.
Cancellation, missing local storage, expiry, or tampering creates no rows.

## UI and accessibility

The visual direction is an editorial field notebook: warm paper surfaces,
ink-blue typography, map-grid details, and a restrained red route accent. The
flow remains one page with three history-backed steps: trip facts, place
selection, and preview/import.

Every input has a programmatic label and linked error. Selection state is
keyboard-operable, focus is visible, route geometry has an ordered textual
alternative, and loading/empty/no-result/provider-error/retry states are
explicit. The layout is designed down to 320 px without horizontal overflow.
RU and EN are complete; BE and ZH use the same full key set and receive smoke
coverage.

## Security and data constraints

- Public queries have strict length/page/count limits and per-IP rate limits.
- JSON parsing rejects oversized requests before planner validation.
- Responses omit embeddings, internal source payloads, admin fields, schedules,
  and unverified prices.
- Tourist POIs must be active canonical rows inside Belarus bounds.
- A foreign departure is transit context only and cannot become a POI card.
- Budget is an integer from 0 through 1,000,000 BYN and is never changed
  automatically.
- A zero budget prioritizes catalog rows explicitly marked free and labels
  walking as a suggestion rather than a guaranteed transport plan.

## Verification

Package evidence consists of a unit/contract test for schemas, signatures,
expiry, tampering, caps and URLs; isolated API tests for anonymous non-mutation,
validation, rate/size limits and exactly-once import; and Playwright coverage for
1/5 POIs, the sixth rejection, foreign departure, zero budget, provider
degradation, reload/history, safe auth conversion, accessibility and the
320/360/390/1024/1440 viewport matrix. Existing onboarding smoke remains a
required regression gate.
