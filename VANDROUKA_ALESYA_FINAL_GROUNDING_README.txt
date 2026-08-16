BELTRIP / Vandrouka — Alesya final grounding hotfix
Date: 2026-08-16

This patch is incremental on top of vandrouka-alesya-tz-semantic-hotfix.zip.

Fixes:
1. State consistency: requests that already match current trip dates/budget are recognized and answered as already satisfied.
2. User-created calendar/route titles no longer imply city/type/location; trip context carries explicit provenance.
3. New named POI recommendations are grounded; the model may not invent extra places from memory/web.
4. Current facts force web refresh (visa/entry/border/flight/schedule/ticket/price/opening-hours/weather).
5. Reply language follows the current message even when the UI locale is Russian.
6. Simplification requests no longer get unrelated extra POIs and Alesya does not end every answer with a follow-up question.
7. The trip summary copy now describes Alesya as an informational travel guide.
8. Alesya never tells the user that an object is absent from the internal catalog/database; a final UI sanitizer guards this too.

No SQL migration is required.

After unpacking into C:\vandrouka:

Backend:
  cd C:\vandrouka\server
  npm run type-check
  npm run build

Frontend:
  cd C:\vandrouka\client
  npm run check:i18n
  npm run type-check
  Remove-Item -Recurse -Force .next,.next-dev -ErrorAction SilentlyContinue
  npm run build:prod

Static checks:
  cd C:\vandrouka
  node qa\verify-alesya-tz-contract.mjs
  node qa\verify-alesya-final-grounding.mjs

Expected:
  19/19 Alesya strict-TZ checks passed
  14/14 Alesya final-grounding checks passed
