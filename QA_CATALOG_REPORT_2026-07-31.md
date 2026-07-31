# Package 05 — Catalog, Content Quality, and Image Rights QA

Date: 2026-07-31
Scope: remediation prompt 05 only. Group, invitation, and curator work from package 09 was not changed.

## Result

The package 05 catalog contract is implemented with zero blocking validator findings. Public catalog, guest-planner catalog reads, route-place retrieval, and RAG now expose only active published Belarus records. Unverified ratings and volatile metadata are nullable, internal source references remain private, and images stay hidden until the stored-photo rights record is complete and approved.

No production data was deleted. Migration `035_catalog_content_rights.sql` is additive, and repeated canonical seed runs preserve unrelated and admin-moderated rows.

## Catalog Quality Snapshot

Canonical records: 228.

- Categories: culture 85, food 55, nature 49, entertainment 39.
- Published: 228; draft/pending/rejected/archived: 0 in the static canonical snapshot.
- Blocking findings: 0.
- Duplicate-name review queue: 2 records.
- Duplicate-coordinate review queue: 6 records.
- Stale or unverified content queue: 205 records.
- Missing photo source queue: 89 records.
- Missing photo license queue: 228 records.
- Placeholder-photo candidate queue: 47 records.

These are moderation warnings, not public truth claims. The conservative publication policy hides unlicensed images and provenance-dependent values until verification is complete. Full machine-readable evidence is written to `qa/artifacts/catalog-<UTC>/catalog-quality.json` by `npm run catalog:validate`.

## Verification

Passed:

- Server `catalog:validate`, `test:catalog`, and isolated `test:catalog:db`.
- Client `test:catalog`, `check:i18n`, and `test:alesya`.
- Isolated catalog API gate: 5/5.
- Catalog Playwright matrix: 6 passed, 4 intentionally skipped. Functional filtering ran on Chromium 1440, Firefox 1024, WebKit 1440, iOS 390, and Android 360; licensed-photo failure behavior ran once on Chromium.
- Axe critical/serious accessibility gate: 0 violations after catalog secondary-text contrast correction.
- Full `qa:static`: 10/10, including client/server type checks, lint, production builds, landing build, i18n, Alesya policy, canonical validation, and tracked-secret scan.
- QA artifact privacy scanner passed after failed diagnostic traces were moved outside the repository.

## External Shared-Workspace Notes

The current uncommitted package 09 migration introduces a `trip_members` role constraint while the shared fixture still inserts `curator` as a member. Consequently, a fresh full `qa:env:up` stops at that package 09 fixture row even though PostgreSQL and services can become ready. This report does not alter that migration, fixture role, or any group/invitation/curator behavior.

The optional live Alesya QA suite also reports `AI API key not configured` in the isolated runtime. Client Alesya policy regression tests pass; no model/provider contract was changed by package 05.
