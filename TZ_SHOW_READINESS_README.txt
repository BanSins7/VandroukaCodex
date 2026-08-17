BELTRIP / Vandrouka — TZ SHOW READINESS PATCH

Purpose:
Formal ТЗ reconciliation with emphasis on what the customer can actually click and verify during the acceptance demonstration.

This patch adds/fixes:
- min/max price filter in trip activity catalog;
- true per-participant activity selections with “selected by” UI;
- activity entry-fee budget split only among participants who selected the activity;
- organizer ownership for activities imported from guest planner;
- public footer Blog + developer link;
- admin billing payments/subscriptions visibility;
- admin catalog create draft + edit + archive/restore flow;
- static pages link in CMS navigation;
- tighter content-manager access to technical resources;
- profile edit waits for backend persistence and handles duplicate email;
- qa/verify-tz-show-readiness.mjs;
- TZ_SHOW_READINESS_AUDIT.md with the formal acceptance matrix and demo order.

Apply over C:\vandrouka, then run:

cd C:\vandrouka
npm run qa:tz-show

cd C:\vandrouka\client
npm run type-check
Remove-Item -Recurse -Force .next,.next-dev -ErrorAction SilentlyContinue
npm run build:prod

cd C:\vandrouka\server
npm run type-check

Real WEBPAY, final BYN prices, company/legal details, refund policy, fiscal receipt flow, hosting/SSL/WSS, backups and load testing intentionally remain production/external-data tasks.
