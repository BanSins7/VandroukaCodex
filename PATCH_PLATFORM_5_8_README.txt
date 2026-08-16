BELTRIP / Vandrouka patch: tasks 5, 6, 7, 8 + public brand cleanup
Generated: 2026-08-16

Apply over C:\vandrouka with file replacement enabled.
This patch is cumulative and also contains the earlier PublicLayout BELTRIP navigation fix.

After extraction run in separate terminals:

SERVER
cd C:\vandrouka\server
npm run migrate
npm run type-check
npm run build

CLIENT
cd C:\vandrouka\client
npm run payload:migrate
npm run payload:generate
npm run check:i18n
npm run type-check
Remove-Item -Recurse -Force .next -ErrorAction SilentlyContinue
npm run build:prod

STATIC CONTRACT CHECK
cd C:\vandrouka
node qa\verify-platform-completion-5-8.mjs

Then start backend on :4000 and frontend on :3000.

Manual smoke:
1. /about -> BELTRIP fallback, no free AI-guide promise.
2. /tariffs -> published CMS page title/subtitle/body overrides fallback.
3. /admin -> Pages supports draft/published, title <=125, body <=15000, metaTitle/metaDescription.
4. Trip Settings -> PDF, Excel, copy read-only link, route QR.
5. Trip Route -> PDF and Excel; exports from this screen include the captured route map and participant budget.
6. Open read-only link in incognito -> route visible, no edit/chat/budget/member access.
7. Group invite QR still joins through invite-token flow (separate from read-only route QR).
8. / -> only landing logo changed to BELTRIP; planner/login/register controls remain unchanged.
