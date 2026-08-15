# Belarus.travel catalog importer

## Purpose

`server/scripts/importBelarusTravelCatalog.ts` discovers public Russian-language landmark pages under `https://ru.belarus.travel/landmarks/*`, parses source-backed catalog fields, and upserts them into canonical PostgreSQL `location_catalog` without deleting unrelated rows.

The importer is deliberately idempotent. It first matches a normalized `source_url` (trailing slash does not matter), then a normalized name plus matching locality/proximity, so a rerun refreshes the same catalog row instead of multiplying duplicates or collapsing same-named places in different cities. Rows that have `moderated_at` are not overwritten by the crawler; only missing provenance/contact metadata and verification timestamps are filled. Once a canonical seed row becomes source-backed, the startup seed no longer overwrites it, so imported facts survive server restarts.

## Collected fields

For each discovered card the runtime report keeps: source URL/slug, title, description, normalized application category, original rubric tags, address, locality, region, coordinates, geocoding source, verified minimum entry fee when the page contains a current-price statement, full price details, working hours, visit/tour duration when explicitly stated, primary image URL, website, email, phone, and fetch timestamp.

Unknown values remain null. A historical sentence such as an old construction cost is not accepted as a current entry fee. Group/package prices such as “480 BYN per group” remain in `price_details` for display but are deliberately not written to per-person `entry_fee`, because `entry_fee` participates in trip budget calculations. No rating is invented. No `[0,0]` or Minsk fallback coordinate is permitted.

Accommodation pages are still parsed and recorded in the report, but are not published into `location_catalog`: lodging is owned by the live lodging-provider flow. Restaurants/food and tourist attractions may enter the canonical catalog.

## Discovery and source safety

1. Read `/robots.txt` and stop if `/landmarks` is disallowed.
2. Discover landmark URLs from declared/default sitemaps, including sitemap indexes.
3. Fall back to a bounded same-host crawl of landmark/rubric pages if sitemap discovery is incomplete.
4. Rate-limit source requests and retry only bounded `429/5xx` failures.
5. Before republishing source material, verify the current Belarus.travel reuse notice on the source homepage. A live import aborts if the notice is no longer present.
6. Every imported record keeps an active `source_url`; public `/catalog`, authenticated “Интересные места”, and guest-planner cards expose a Belarus.travel source link.

Primary source photos are downloaded only when the runtime notice check succeeds. They pass the existing catalog-photo SSRF/type/size/redirect checks, are normalized to bounded WebP, and are stored with attribution `Belarus.travel`, source-page provenance, verification time, and `proprietary-approved` rights metadata. If that safety gate fails, photos are not published.

## First local run

From `C:\vandrouka\server` with local PostgreSQL already running:

```powershell
npm run migrate
npm run test:belarus-travel-parser
npm run catalog:import:belarus-travel -- --dry-run --limit=20 --no-photos
```

Inspect `server/.cache/belarus-travel-import-report.json`. The report contains every parsed card in the run plus counts by status/region/locality, unresolved-locality/coordinate quality counters, lodging counts, and explicit failures/skips.

Then run a small real import:

```powershell
npm run catalog:import:belarus-travel -- --limit=20
npm run rag:index
```

Verify those places in:

- `/ru/catalog`
- authenticated trip → `Интересные места`
- `/ru/planner` step 2
- Alesya queries about one newly imported place

## Full import

When the limited run is correct:

```powershell
npm run catalog:import:belarus-travel
npm run rag:index
```

Optional flags:

```text
--dry-run
--limit=100
--concurrency=1..6
--no-photos
--no-geocode
--report=C:\path\report.json
```

Do not use `--no-geocode` for the final full import unless source pages already expose coordinates: rows without trustworthy Belarus coordinates are reported and skipped instead of receiving invented coordinates.

For small local dry-runs, the importer can still use Nominatim when `GEOAPIFY_API_KEY` is absent. The full snapshot scraper does not bulk-query the public Nominatim service. Configure `GEOAPIFY_API_KEY` in `server/.env.local` and it uses Geoapify structured/free-form forward geocoding for missing coordinates. The key stays local and must never be committed.

To test Geoapify against an already-created 20-card report without re-scraping Belarus.travel or touching PostgreSQL:

```powershell
npm run test:belarus-travel-geoapify
```

It reads `.cache/belarus-travel-import-report.json`, sends only unresolved attraction addresses to Geoapify, and writes `.cache/belarus-travel-geoapify-test.json`.

## Verification after import

```powershell
cd C:\vandrouka
npm run qa:belarus-travel
node qa\verify-five-fixes.mjs

cd C:\vandrouka\server
npm run test:belarus-travel-parser
npm run build

cd C:\vandrouka\client
npm run check:i18n
npm run build:prod
```

Database sanity checks can be run in PostgreSQL:

```sql
SELECT count(*)
FROM location_catalog
WHERE is_active = true
  AND content_status = 'published'
  AND source_url LIKE 'https://ru.belarus.travel/landmarks/%';

SELECT region, city, count(*)
FROM location_catalog
WHERE source_url LIKE 'https://ru.belarus.travel/landmarks/%'
GROUP BY region, city
ORDER BY region, city;
```

The import does not remove existing canonical locations. Re-running it refreshes unmoderated source-backed rows and marks changed records `rag_status='pending'`; `npm run rag:index` makes those updates available to Alesya immediately.


## Staged real publication: 100-card preview, then 3000-card batch

The recommended publication path is now snapshot-first. Both commands require at least 75% trustworthy coordinate coverage before PostgreSQL is touched, store real source photos as local WebP in the snapshot, import only `ready` attraction rows, and run `rag:index` automatically after the DB write. Lodging, unresolved coordinates, and parser failures remain in the snapshot report and are not published as tourist POIs.

From `C:\vandrouka\server`:

```powershell
npm run catalog:belarus-travel:preview100
```

This creates `.cache/belarus-travel-preview-100`, imports the publishable rows into the database configured by `DATABASE_URL`, imports the already-downloaded WebP photos without a second network fetch, and refreshes Alesya RAG.

After reviewing the 100-card result:

```powershell
npm run catalog:belarus-travel:production3000
```

This repeats the same guarded flow for exactly 3000 landmark pages using `.cache/belarus-travel-production-3000`. The production command is idempotent by source URL/name/locality/proximity and preserves moderated rows.

A local Windows run changes the local PostgreSQL database and therefore the local platform. It does not copy database rows through Git. To publish the same cards on `beltripplanner.com`, deploy the code and run the corresponding command on the VPS with the production server environment/`DATABASE_URL`.

Alesya has two catalog paths after import: direct stable-place retrieval reads active published `location_catalog` rows, and the final `rag:index` call writes/refreshes `location_catalog` knowledge chunks so descriptions, addresses, source-backed price details, contacts, and coordinates are available in RAG as well.
