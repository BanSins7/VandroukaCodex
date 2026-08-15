Vandrouka — Belarus.travel catalog importer patch

Copy every file/folder from this archive over C:\vandrouka, preserving paths.
Do not delete existing folders.

First checks (from C:\vandrouka):
  npm run qa:belarus-travel
  node qa\verify-five-fixes.mjs
  node qa\verify-trip-reminders.mjs

Then (from C:\vandrouka\server, local PostgreSQL running):
  npm run migrate
  npm run test:belarus-travel-parser
  npm run build

Then client:
  cd C:\vandrouka\client
  npm run check:i18n
  npm run build:prod

Do NOT start the full import first. Run a live dry-run sample:
  cd C:\vandrouka\server
  npm run catalog:import:belarus-travel -- --dry-run --limit=20 --no-photos

Report:
  C:\vandrouka\server\.cache\belarus-travel-import-report.json

After the sample is reviewed, run a 20-card real import, then the full import.
See docs\belarus-travel-import.md for details.
