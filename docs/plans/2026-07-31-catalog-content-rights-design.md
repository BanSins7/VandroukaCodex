# Package 05: Catalog Content and Rights Design

## Scope

Package 05 owns the canonical Belarus POI catalog, its public and RAG read contracts, catalog-photo provenance, allowlisted Payload catalog metadata, and reproducible catalog quality checks. It does not change guest planner behavior, groups, budgets, notifications, or legacy booking compatibility.

## Data contract

Append-only migration `035` extends `location_catalog` with content lifecycle, source, verification, freshness, rating provenance, recommended-duration provenance, and RAG state. It extends `location_catalog_photos` with attribution, license, canonical source URL, and verification state. Existing rows and stored image bytes are preserved. Unknown existing catalog rows become non-public `pending` records; the canonical seed explicitly publishes only its known verified IDs. The seed must never deactivate unrelated rows.

Unknown values remain null. Legacy required presentation columns remain populated only for schema compatibility and are not treated as verified facts by new public contracts.

## Read and indexing flow

Public catalog queries return only active, published rows. Category, city, search, pagination, and price filtering execute server-side with deterministic ordering and a bounded page size. Unknown prices are included by default and the response declares that policy. Ratings are public only when source, scale, and rating count are present. Price, opening-hours, and duration metadata include verification/freshness semantics.

RAG indexing uses only active, published catalog rows. It omits unverified rating, price, and opening-hours claims and never indexes supplier PII. Catalog edits set `rag_status=pending`; only confirmed indexing changes it to indexed.

## Image safety and rendering

Stored photos are publicly available only when their attribution, allowed license, canonical public source URL, and verification state are complete. Legacy bytes are preserved but hidden until moderated. Remote imports reject non-HTTP(S), credentials, private/reserved hosts and addresses, unsafe redirects, oversized responses, and non-image content. A failed image collapses the media region; no generic travel photograph substitutes for the POI.

## Administration

Existing Payload catalog roles remain unchanged: superadmin, admin, and content-manager may edit allowlisted catalog metadata. Public users cannot access moderation fields. Admin writes validate lifecycle, source, freshness, rating, photo, and Belarus-coordinate contracts and create an audit record. Failed RAG reindex remains visibly pending.

## Verification

The package adds deterministic contract tests for normalized and legacy categories, public visibility, price policy, stable ordering, photo licensing and SSRF, RAG visibility, and seed preservation/idempotency. `catalog:validate` emits a sanitized JSON artifact containing blocking findings, warnings, and counts by category, locale, region, and status, with nonzero exit on critical violations. The full package gate follows `05_CATALOG_CONTENT_AND_RIGHTS.md` plus client/server builds and the isolated API/browser checks required by the global contract.
