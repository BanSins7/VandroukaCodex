Vandrouka Belarus.travel v3.2.1 — no coverage stop for remaining2775

Change:
- catalog:belarus-travel:remaining2775 now passes --min-coverage=0 to both snapshot scrape and snapshot import.
- Nothing else in the existing v3.2 pipeline is changed.
- The 2775 run will not stop because geocoding coverage is below 75%.
- Only ready attraction rows with a successfully downloaded local photo are published because --require-photo remains enabled.
- lodging / needs-geocode / failed rows remain in the snapshot only.
- catalog:hide-no-photo still archives public catalog rows with no approved stored photo.
- rag:index still runs at the end.

Run:
  cd C:\vandrouka\server
  npm run catalog:belarus-travel:remaining2775
