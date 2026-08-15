Belarus.travel parser v2.5

Changes:
- structured Nominatim address query before free-form lookup
- normalized Belarusian/Russian address abbreviations
- accepts exact named POI on matching city+street when OSM omits house_number
- tolerates same primary building number variants (e.g. 11 vs 11/1) only with strong POI/street/city evidence
- keeps rejecting title-only false hits elsewhere in a city
- extracts coordinates from common embedded map URL/data formats before external geocoding
- regression test now 8/8

After copying over C:\vandrouka:
  cd C:\vandrouka\server
  npm run test:belarus-travel-parser
  npm run catalog:import:belarus-travel -- --dry-run --limit=20 --concurrency=2 --no-photos
  npm run test:belarus-travel-live
