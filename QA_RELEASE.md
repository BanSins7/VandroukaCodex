# Vandrouka Release QA

Target defaults to `https://beltripplanner.com`. Reports go to ignored `qa/artifacts/<run-id>`.

## Commands

```bash
npm install
npx playwright install chromium firefox webkit
npm run qa:static
npm run qa:api
npm run qa:alesya
npm run qa:providers
npm run qa:e2e
npm run qa:release
```

Public guest planner changes additionally require `npm run test:guest-planner` in both `client/` and `server/`, then `npm run qa:e2e -- --grep "guest planner"`. The isolated QA environment provides deterministic Nominatim/OSRM fixtures and exercises provider timeout, HMAC expiry/tampering, rate limits, oversized payloads, and concurrent exactly-once import without contacting production services.

Catalog/content-rights changes additionally require server `npm run catalog:validate && npm run test:catalog`, client `npm run test:catalog && npm run check:i18n && npm run test:alesya`, then isolated `npm run qa:api` and `npm run qa:e2e -- --grep "catalog"`. Review `qa/artifacts/catalog-<UTC>/catalog-quality.json`: blocking findings must be zero; stale, duplicate-review, missing-source, placeholder, and unlicensed-photo warnings must have an explicit moderation disposition and must remain hidden from public image/rating/volatile metadata surfaces.

Set `QA_BASE_URL` to change target. Full authenticated suite requires three disposable users:

```bash
export QA_ORGANIZER_EMAIL='qa-release-organizer@example.com'
export QA_ORGANIZER_PASSWORD='...'
export QA_MEMBER_EMAIL='qa-release-member@example.com'
export QA_MEMBER_PASSWORD='...'
export QA_OUTSIDER_EMAIL='qa-release-outsider@example.com'
export QA_OUTSIDER_PASSWORD='...'
```

Emails must start with `qa-release-` or use `+qa-release-` aliases. `qa:release` fails when credentials are absent. Destructive cleanup only targets trips created with current `qa-release-*` run ID.

Set `QA_TEST_EMAIL` to a disposable deliverable inbox to exercise the active email provider. Set `QA_REQUIRE_EMAIL=1` to make delivery a hard gate. The provider suite also verifies Google configuration and real Yandex station/flight responses. Run `server npm run test:email` to verify provider selection, SMTP priority, and address validation without sending externally.

## Release Gate

- P0: security breach, data loss, global outage. Blocks release.
- P1: auth, onboarding, trip, invite, route, Alesya, collaboration, or mobile core flow broken. Blocks release.
- P2/P3: document owner, workaround, deadline.
- Payment checkout: approved unsupported exception until Webpay integration.

Before production mutations: PostgreSQL backup, uploads backup, restore verification, deployed SHA parity, PM2/Nginx health. If SSH or backup verification fails, run public/read-only suites only.

Run `qa:static` before starting `next dev`. Do not run `next build` and runtime/Playwright suites concurrently because both use `client/.next`; restart the client after static builds, then run providers, Alesya, and E2E sequentially.
