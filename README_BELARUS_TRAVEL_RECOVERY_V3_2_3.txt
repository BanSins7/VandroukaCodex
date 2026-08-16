Vandrouka Belarus.travel recovery v3.2.3

Purpose:
- Do NOT re-scrape the finished 2775 snapshot.
- Make binary photo writes atomic against the location_catalog FK parent.
- Make catalog cleanup fail if any Belarus.travel public row still lacks an approved WebP.
- Replace the fragile inline rag:index promise command with a dedicated awaited script.

After overlaying on C:\vandrouka:
1) cd C:\vandrouka
   node qa\verify-belarus-travel-recovery-v323.mjs
2) cd C:\vandrouka\server
   npm run catalog:repair:belarus-travel-photos -- --input=.cache/belarus-travel-remaining-2775/places.json
   npm run catalog:hide-no-photo
   npm run rag:index
   npm run rag:pgvector:check
   npm run rag:search:smoke

Only after these pass, run catalog:belarus-travel:topup100.
