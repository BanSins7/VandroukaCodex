Vandrouka route / transport / lodging hotfix

Apply over the project root with file replacement.
No database migration is required.

Changes:
- hides the temporary "Participant departures" panel from Route;
- removes generic "Transit / Переезд" from the route transport picker;
- transport picker now shows separate local-engine ETA/distance for car, bus and train before selection;
- selected mode is recalculated through the same transportEstimator engine and keeps rail "via" information;
- lodging service-stop lookup no longer calls Overpass; it uses the canonical location_catalog via /api/locations/catalog?kind=lodging;
- Next lodging proxy is also catalog-backed, so stale callers do not hit Overpass.

After applying:
Backend: npm run build && npm start
Client:  npm run build:prod && npm start
