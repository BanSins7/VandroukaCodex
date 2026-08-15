Belarus.travel parser v2.3

Fixes discovered by the second live 20-card dry-run:
- decodes &bull; / middot entities in descriptions;
- strips generic info@belarustourism.by feedback text from descriptions;
- makes Nominatim matching strict for source addresses with house/street/rural locator;
- rejects title/city matches that point to a different address;
- keeps accepting a matching addressed candidate.

Run:
  cd C:\vandrouka\server
  npm run test:belarus-travel-parser
  npm run catalog:import:belarus-travel -- --dry-run --limit=20 --concurrency=2 --no-photos

Do not run a full import until the new live report is reviewed.
