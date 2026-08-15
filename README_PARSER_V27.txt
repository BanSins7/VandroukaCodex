Vandrouka Belarus.travel parser v2.7

Cumulative patch: live-photo probe, improved parser/geocoding, Geoapify support, and a local ignored Geoapify key file.

One-command guarded full run from C:\vandrouka\server:
  npm run catalog:belarus-travel:all

It first runs parser tests, a fresh 20-card dry-run, Geoapify enrichment, and the live photo/field probe. The full snapshot starts only if every preflight command exits successfully.

The snapshot scraper does not write PostgreSQL.
