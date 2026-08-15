Belarus.travel parser v2 after 20-card dry-run review.

Fixes:
- multi-query Nominatim fallback for unresolved coordinates
- address segment de-duplication
- Belarus.travel rubric based categories (gastronomic -> food, sport -> entertainment, etc.)
- robust lodging detection for "гостинично-ресторанный" and related names
- preserves legitimate closing quotes in titles
- blocks false working-hours matches such as "заведение работает под управлением..."
- no generic header/footer links or belarustourism.by guide links as object contacts
- richer descriptions and source-footer cleanup
- photoRightsApproved report is independent of --no-photos

After copying over C:\vandrouka run:
  cd C:\vandrouka
  npm run qa:belarus-travel
  cd C:\vandrouka\server
  npm run test:belarus-travel-parser
  npm run catalog:import:belarus-travel -- --dry-run --limit=20 --concurrency=2 --no-photos

Do not run the full import until this second 20-card report is reviewed.
