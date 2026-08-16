Vandrouka Belarus.travel recovery v3.2.4

Purpose:
- Fix cleanup case where rows are SELECTed as public/no-photo but archived=0.
- Uses the same SQL predicate directly in UPDATE instead of passing selected ids
  back through ANY($1::text[]).
- Does NOT scrape, download, import, or modify snapshot files.
- Keeps fail-closed verification: remaining public/no-photo rows must be zero.

Run from C:\vandrouka after overlay:
  node qa\verify-belarus-travel-cleanup-v324.mjs

Then:
  cd C:\vandrouka\server
  npm run catalog:hide-no-photo
  npm run rag:index
  npm run rag:pgvector:check
  npm run rag:search:smoke
