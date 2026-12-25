# Catalog content and image-rights contract

The canonical catalog contains stable Belarus POIs and food experiences. Hotels, transport, tickets, current prices, availability, and current opening hours remain live-provider data and must not be invented from catalog records.

## Publication lifecycle

- Public reads require both `is_active = true` and `content_status = 'published'`.
- Lifecycle values are `draft`, `pending`, `published`, `rejected`, and `archived`.
- Canonical seed IDs are published; unrelated rows are preserved and fail closed as `pending` after migration 035 until moderated.
- A moderator action is preserved across seed reruns. Approved photo provenance is never reset by the seed.
- Catalog edits and failed RAG refreshes persist `rag_status = 'pending'`. Only a successful refresh persists `indexed`.
- Public and guest responses never expose internal source references or RAG metadata.

## Public API

`GET /api/locations/catalog` supports:

- `category=culture|food|nature|entertainment`; normalized groups retain compatible legacy source categories;
- `city=<exact city>` and `q=<text>`;
- `theme=<tag[,tag...]>` using the stable Catalog 2.0 theme taxonomy; multiple tags use overlap/OR semantics, which also supports an aggregate UNESCO collection;
- `page>=1` and a server-clamped `limit` of at most 48;
- `minPrice` and `maxPrice` from 0 through 1,000,000 BYN;
- `unknownPrice=include|exclude|only` (default `include`).

When a price range is supplied with `unknownPrice=include`, verified prices are range-filtered and unknown prices remain in the result. `exclude` removes unknown prices; `only` returns only unknown prices. The response repeats this policy in `pricePolicy` so the UI can explain it.

Stable ordering is category, city, localized Russian/canonical name, then stable ID. Draft, pending, rejected, archived, inactive, and foreign tourist records are not public.

## Metadata semantics

- Unknown entry fee is `null`, never zero. Zero is displayed only for a sourced free entry.
- Rating is an editorial value on the 0..5 scale and is public whenever it is inside that scale. Its source URL, scale and review count are optional and are published next to it when recorded.
- Visit duration is editorial/sourced duration, never opening hours.
- Price and opening-hours metadata carry verification/freshness state; stale values are labelled.
- Missing BE/ZH source translations use an explicit RU fallback marker. Missing localization is never silently represented as a translation.


## Catalog 2.0 taxonomy and official provenance

The compatibility `category` remains one of `culture`, `food`, `nature`, or `entertainment`. Product-facing thematic classification is separate and lives in `theme_tags`. Stable tags include sightseeing, UNESCO World Heritage/Tentative/Intangible, eco/religious/ethno/military-history/gastronomic/active tourism, national park, nature reserve, zakaznik, Ramsar, and biosphere. Raw upstream `source_tags` are never promoted into the public product contract.

`aliases`, `unesco_status`, and `protected_area_tags` support canonical deduplication and precise thematic filtering. UNESCO World Heritage, Tentative List, and Intangible Heritage are not interchangeable. Struve Arc map points are separate canonical place candidates rather than one invented map coordinate. Intangible heritage may be attached only to a genuine physical anchor; no synthetic coordinates are created for an abstract tradition.

`location_catalog_sources` stores multi-source provenance for audit/deduplication. It is admin/internal data only. The Belarus.by registry is a coverage map of official tourism entities and themes, not permission to reproduce Belarus.by articles or photographs. Import merges only taxonomy and aliases explicitly declared by a curated registry entry into an exact canonical name/alias match or an explicit reviewed legacy identity in ordered `preferredCatalogIds`. A reviewed ID is still checked against region/coordinates, and if that ID is absent the importer does not substitute another exact-name row automatically. Keyword/category heuristics must never mass-classify the existing catalog; fuzzy/proximity matching is never an identity decision. Proximity is only a strict 1 km blocker before creating a new draft, with narrowly enumerated `nearbyDistinctCatalogIds` for known separate objects such as the Krasny Bereg estate versus the children’s memorial. New rows require a complete verified creation payload and always start inactive as drafts; entries marked `publishIfNew: false` are review-only when no canonical row exists.

The Belarus.by CLI is preview-only by default. A database write requires explicit `--apply`; the complete plan is built before any write and is hard-blocked if a plan exceeds the curated registry size and is blocked at configured update/create caps unless an explicit large-change override is supplied after review. The apply phase is one PostgreSQL transaction, provenance insertion is non-destructive (`ON CONFLICT DO NOTHING`), and every taxonomy change has a before/after snapshot. Rollback refuses to overwrite taxonomy or delete a created draft if that row was edited after the import, reporting a `rollback-conflict` instead. This makes catalog content rollback conservative and avoids erasing later moderator work.

## Images

A stored catalog image is public only when all of these are present:

1. explicit approval;
2. attribution;
3. an allowlisted license (`CC0`, supported `CC-BY`/`CC-BY-SA`, public domain, or reviewed proprietary use);
4. a safe public HTTP(S) source page;
5. a valid verification timestamp.

Remote import pins the validated public DNS address for the request, revalidates every redirect, permits at most four redirects, enforces a 30-second total timeout, accepts image content types only, rejects empty bodies, and caps input at 10 MiB. Private/local/link-local/documentation IPs, credentials, `data:`, `file:`, and local hostnames are rejected. Broken or missing images collapse without generic travel artwork. Public cards show place-specific alt text plus attribution/license linked to the source.

Photo candidate discovery is non-publishing. The provider rules are:

- Wikimedia Commons: read per-file author/license metadata; only allowlisted licenses can be approved.
- Pexels: optional API integration; an approved stored copy keeps the Pexels license, photographer credit, source page, and verification timestamp.
- Openverse: discovery only until an administrator opens the original source and explicitly confirms the license/attribution. Openverse metadata alone is not sufficient verification.
- Unsplash: API results are reference-only in this stored-media workflow. Automatic approval/copying is blocked because the API requires hotlinking and download tracking.

Approving a new candidate archives the current stored WebP and rights metadata first. `Откатить фото` restores the latest archived photo. Candidate URLs themselves are never used as public card images; public cards continue to render only the normalized stored WebP endpoint.

## RAG boundary

Only active published rows are indexed. Internal source references and supplier contact fields are not included. Ratings, prices, and opening hours enter a chunk only when their required provenance is present; provider failure leaves the item pending rather than inventing content. Accommodation search has no static-catalog fallback.

## Validation and rollback

Run:

```bash
cd server
npm run catalog:validate
npm run test:catalog
cd ../client
npm run test:catalog
npm run check:i18n
```

`catalog:validate` writes a sanitized `qa/artifacts/catalog-<UTC>/catalog-quality.json` report with duplicate, coordinate, category, locale, source, URL, staleness, image-rights, publication, and RAG-policy findings plus counts by group, locale, region, source batch, and status. Blocking violations produce a nonzero exit; missing/stale/unlicensed candidates remain visible warnings and are never deleted automatically.

Migrations `035_catalog_content_rights.sql`, `036_catalog_nullable_rating_compat.sql`, and `052_catalog_v2_taxonomy_sources_photos.sql` are additive. Migration 036 drops only the legacy `location_catalog.rating NOT NULL` constraint so unknown ratings can be represented honestly as null. Migration 052 adds taxonomy, import-run/provenance, photo-candidate, and photo-history structures without dropping existing data. Catalog 2.0 content changes are rolled back through the recorded import run and photo history; the additive schema can safely remain in place. Before a Belarus.by apply, run `npm run catalog:import:belarus-by -- --no-fetch` (or omit `--no-fetch` to verify sources) and review `plannedUpdates`, `plannedCreates`, `needsReview`, and `safety`. Only then use `npm run catalog:import:belarus-by -- --apply`. Production removal of columns/tables still requires a separately reviewed backup/restore plan; there is deliberately no destructive down migration.
