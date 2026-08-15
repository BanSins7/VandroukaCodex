Belarus.travel parser v2.2

Fixes the parser-test mismatch introduced by v2 and tightens description cleanup:
- unit test now validates the richer article-body description rather than requiring the OG description phrase;
- price/schedule/duration/contact paragraphs are excluded from the narrative description;
- parser regression suite reaches 6/6 in the supplied fixture set.

Copy this archive over C:\vandrouka\ and rerun:
  cd C:\vandrouka\server
  npm run test:belarus-travel-parser
  npm run catalog:import:belarus-travel -- --dry-run --limit=20 --concurrency=2 --no-photos
