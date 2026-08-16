Belarus.travel recovery patch after the 2775 run.

What this fixes:
- restores the v3.2 scraper that actually honors --offset and --geoapify-max-requests
- restores --require-photo behavior in the snapshot importer
- adds the missing hideCatalogWithoutPhotos.ts script
- scopes no-photo cleanup to Belarus.travel rows only
- re-resolves the persisted catalog parent before inserting an FK-backed photo
- adds a repair command for already-imported snapshot photos
- adds a top-up command for positions 2776-2875, because the completed run used the older scraper and processed positions 1-2775

Recovery, without re-scraping 2775 pages:
  cd C:\vandrouka\server
  npm run catalog:belarus-travel:recover2775

Then top up the 100 pages that the old offset-ignoring run missed:
  npm run catalog:belarus-travel:topup100

QA:
  cd C:\vandrouka
  node qa\verify-belarus-travel-recovery.mjs
