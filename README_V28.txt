Vandrouka Belarus.travel parser v2.8

Fixes:
- Geoapify now geocodes the clean postal address first (without requiring the attraction title).
- Geoapify readiness gate requires at least 80% coverage on the 20-card probe before full scrape starts.
- The gate no longer repeats the exact same Geoapify requests and wastes credits.
- Missing source rubric/tags on Belarus.travel are optional provenance, not a live-test failure.
- Invalid https://cdn.belarus.travel/Files/ placeholder is rejected as a photo URL.
- Live probe downloads photos only for targets that are expected to have a real image.

Run:
  cd C:\vandrouka
  npm run qa:belarus-travel
  cd C:\vandrouka\server
  npm run test:belarus-travel-parser
  npm run catalog:belarus-travel:all

The full scrape starts only if parser + 20-card Geoapify coverage + live field/photo tests pass.
PostgreSQL is not modified by these test/snapshot commands.
