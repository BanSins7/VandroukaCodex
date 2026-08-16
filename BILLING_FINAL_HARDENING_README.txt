BELTRIP — billing final local hardening

This patch is incremental. Apply it AFTER:
- vandrouka-webpay-billing-foundation.zip
- vandrouka-billing-dashboard-ts-fix.zip
- vandrouka-billing-on-conflict-hotfix.zip

Closed in this patch:
1) Server-side payment wall for unpaid invited members on private trip workspace APIs.
2) Escort support endpoint requires authenticated ESCORT entitlement and stores requester_user_id.
3) Organizer-vs-individual payment mode is shown directly in both invitation flows.
4) Copy-invite-link entry points lead through the invite modal so billing mode is visible before link creation.
5) Annual discount badge is derived from server monthly/annual prices (no hard-coded 17%).
6) Active ESCORT tier exposes the real escort-request form from billing.
7) Admin escort requests include requester email.
8) QA expanded to cover the above.

After extraction over C:\vandrouka:

cd C:\vandrouka\server
npm run migrate
npm run type-check
npm run build

cd C:\vandrouka\client
npm run check:i18n
npm run type-check
Remove-Item -Recurse -Force .next,.next-dev -ErrorAction SilentlyContinue
npm run build:prod

cd C:\vandrouka
npm run qa:billing

Expected QA: 68/68 billing foundation checks passed.

Real WebPay stays intentionally disabled until official sandbox/merchant credentials and current integration docs are received.
