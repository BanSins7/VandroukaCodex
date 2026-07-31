# Package 04 — Public Guest Planner QA

Date: 2026-07-31

## Scope

- anonymous localized `/planner` flow and `/planner/import` confirmation;
- bounded canonical catalog, Belarus POI validation, foreign transit departure;
- provider-backed route estimate and honest degraded state;
- session-only draft recovery, signed expiry, tamper protection, and exactly-once import;
- responsive/accessibility/browser matrix and landing/header entry points.

## Automated evidence

The implementation includes:

- `server/scripts/testGuestPlanner.ts` for field bounds and signed-draft contracts;
- `client/scripts/test-guest-planner.ts` for storage/schema and safe redirect contracts;
- `qa/api.mjs` coverage for anonymous non-persistence, 1/5/6 POI behavior, foreign POI rejection, zero budget, timeout degradation, payload/rate bounds, tampering/expiry, and concurrent idempotent import;
- `qa/e2e/guest-planner.spec.mjs` for the full public flow in Chromium, Firefox, WebKit, iOS, and Android viewports, plus 320 px and axe accessibility checks.

## Final results

- client: `type-check`, `check:i18n`, `test:guest-planner` (12/12), `lint` (0 errors; repository baseline warnings only), and production `build` passed;
- server: `type-check`, `test:guest-planner` (18/18), and `build` including the Vite landing passed;
- root static release gate: 10/10 passed;
- isolated API: 53/53 passed, including concurrent exactly-once import and cleanup;
- guest-planner E2E: 13 passed; 32 project duplicates intentionally skipped because their extended cases run once in Chromium. The core flow passed in Chromium 1440, Firefox 1024, WebKit 1440, iOS 390, and Android 360;
- authenticated onboarding regression, RU/EN/BE/ZH direct URLs, axe serious/critical scan, provider degradation, history/reload, safe auth redirect, and 320 px overflow checks passed;
- isolated smoke: 4/4 passed;
- artifact privacy scanner: 156 files passed. Failed-run traces containing QA credentials were quarantined outside the publishable artifact root; final reports/screenshots contain no scanner findings.

Evidence:

- `qa/artifacts/api-2026-07-31T18-51-06-927Z`;
- `qa/artifacts/e2e-2026-07-31T19-02-12-801Z`;
- `qa/artifacts/smoke-2026-07-31T19-03-54-291Z`;
- `qa/artifacts/static-2026-07-31T19-05-34-952Z`.

Responsive screenshots are stored under the final E2E artifact directory for 1440, 1024, 390, 360, and 320 px viewports.
