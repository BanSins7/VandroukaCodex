Belarus.travel parser v2.4: live field/photo probe + one-shot snapshot scraper

1) DB-free live probe:
   cd C:\vandrouka\server
   npm run test:belarus-travel-live

Checks current live Belarus.travel pages for title, description, category/rubrics,
address, region, price + full price text, opening hours, duration, contacts,
lodging/food classification and real image download.

The image test uses the SAME secure downloader + Sharp/WebP normalization as the
real catalog photo importer. It writes only temporary files under:
   server\.cache\belarus-travel-live-probe\
It does NOT modify PostgreSQL.

2) After the live probe passes, one-shot full scrape to a snapshot (still no DB writes):
   npm run catalog:scrape:belarus-travel -- --concurrency=2

Outputs:
   server\.cache\belarus-travel-snapshot\places.json
   server\.cache\belarus-travel-snapshot\report.json
   server\.cache\belarus-travel-snapshot\photos\*.webp

Important: unresolved coordinates are NOT discarded from the snapshot. They are
kept with status=needs-geocode so the full source harvest does not lose cards.
Lodging pages are also kept in the snapshot with status=lodging but are not marked
as ready attractions. PostgreSQL is not touched by this command.
