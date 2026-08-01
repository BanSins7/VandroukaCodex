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
- `page>=1` and a server-clamped `limit` of at most 48;
- `minPrice` and `maxPrice` from 0 through 1,000,000 BYN;
- `unknownPrice=include|exclude|only` (default `include`).

When a price range is supplied with `unknownPrice=include`, verified prices are range-filtered and unknown prices remain in the result. `exclude` removes unknown prices; `only` returns only unknown prices. The response repeats this policy in `pricePolicy` so the UI can explain it.

Stable ordering is category, city, localized Russian/canonical name, then stable ID. Draft, pending, rejected, archived, inactive, and foreign tourist records are not public.

## Metadata semantics

- Unknown entry fee is `null`, never zero. Zero is displayed only for a sourced free entry.
- Rating is public only with a safe source URL, positive scale, positive integer review count, and a value inside that scale.
- Visit duration is editorial/sourced duration, never opening hours.
- Price and opening-hours metadata carry verification/freshness state; stale values are labelled.
- Missing BE/ZH source translations use an explicit RU fallback marker. Missing localization is never silently represented as a translation.

## Images

A stored catalog image is public only when all of these are present:

1. explicit approval;
2. attribution;
3. an allowlisted license (`CC0`, supported `CC-BY`/`CC-BY-SA`, public domain, or reviewed proprietary use);
4. a safe public HTTP(S) source page;
5. a valid verification timestamp.

Remote import pins the validated public DNS address for the request, revalidates every redirect, permits at most four redirects, enforces a 30-second total timeout, accepts image content types only, rejects empty bodies, and caps input at 10 MiB. Private/local/link-local/documentation IPs, credentials, `data:`, `file:`, and local hostnames are rejected. Broken or missing images collapse without generic travel artwork. Public cards show place-specific alt text plus attribution/license linked to the source.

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

Migrations `035_catalog_content_rights.sql` and `036_catalog_nullable_rating_compat.sql` are additive. Migration 036 drops only the legacy `location_catalog.rating NOT NULL` constraint so unknown ratings can be represented honestly as null. Production rollback requires restoring the pre-migration database backup if the new columns must be removed; there is deliberately no destructive down migration.
