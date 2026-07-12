# Vandrouka Release QA Report - 2026-07-12

## Verdict

**Release blocked until P1 deployment/environment items below are resolved.** The current code passes local static, authenticated API, Alesya fallback, provider, and browser regression gates. The public server still serves an older runtime and cannot be safely deployed or inspected because SSH port 22 times out.

Tested source: `fix/deploy-stability` at base `9731fc5` plus the dual-session auth hardening patch. Remote `origin/deploy` was fetched and matched `9731fc5` before the patch.

## Verified Locally

- Static/build gate: 10/10. Client, Express server, and landing type-check/build pass; i18n and catalog validation pass with 228 active canonical places and 238 RAG chunks.
- Authenticated API: 37/37. Three isolated `qa-release-*` users; auth roles, refresh rotation/replay and concurrent consumption, trip isolation, workspace sections, budget bounds, route coordinate guard, tasks, expenses, bookings, chat edit/reaction/delete, and cleanup.
- Alesya: 7/7. Belarus route, zero budget, foreign scope, bulk mutation, diet, live hotel, prompt injection. Provider exhaustion degrades safely without mutation or HTTP failure.
- Providers: Google OAuth provider configured; generated callback is asserted against the active app host; Google account selection is explicit; logout clears Auth.js and Vandrouka sessions; Yandex Minsk station lookup and Moscow-Minsk flight options pass. Foreign station support is transport-only.
- Browsers: 27/27 across Chromium 1440x900, Firefox 1024x768, and Android Chrome 360x800. Public routes, auth/register, dashboards, tariffs, and RU/EN/BE/ZH locale routes render without fatal console errors.
- Security: headers are generated locally; tampered JWT, anonymous upload, missing RAG service token, untrusted CORS origin, refresh replay, `[0,0]` route coordinates, and budget >5000 BYN are rejected.
- Local PostgreSQL migrations 001-018 applied; 228 attractions and 4 news records seeded. Synthetic trips were deleted after each run.

## P1 Release Blockers

1. **Production is not running this patch.** `https://beltripplanner.com` lacks HSTS, CSP, `X-Content-Type-Options`, and `Referrer-Policy`; Yandex transport API routes return 404. Deploy and rerun all production smoke tests.
2. **VPS administration unavailable.** `ssh root@87.232.65.200` times out on port 22. No PostgreSQL/uploads backup, restore verification, PM2/Nginx inspection, migration dry run, deployment, or 60-minute crash-loop observation was possible.
3. **`app.beltripplanner.com` TLS is invalid.** DNS reaches the VPS, but the certificate covers only `beltripplanner.com`/`www`; add `app.beltripplanner.com` to the certificate and Nginx server block.
4. **Resend sender domain is unverified.** Supplied API key is valid and sandbox delivery succeeds, but Resend rejects `noreply@beltripplanner.com` with HTTP 403: `The beltripplanner.com domain is not verified`. Add/verify domain DNS in Resend before public email confirmation can work. Local registration, one-click verification, and verified password login passed with Resend sandbox sender.
5. **OpenRouter key supplied for local QA is exhausted.** Generative answers now degrade safely, but normal Alesya quality requires funded quota. Confirm the production key and alerts before release.
6. **Client/server `SERVICE_TOKEN` values supplied locally differed.** RAG returned 401 until process-level alignment. Confirm both production processes use one identical token before restart.
7. **Google OAuth allowlist must be updated in Google Cloud.** The client now rejects raw-IP/HTTP production auth bases and generates the canonical production callback. Add exact origins `http://localhost:3000`, `https://beltripplanner.com` and exact callbacks `http://localhost:3000/api/auth/callback/google`, `https://beltripplanner.com/api/auth/callback/google`. Add the `app` host only after its TLS is valid. Until these entries exist, Google correctly returns `redirect_uri_mismatch`.

## Authentication Security Hardening

- Express OAuth exchange now requires server-only `SERVICE_TOKEN`; forged public OAuth identity payloads return `401`.
- Logout revokes local and HttpOnly refresh tokens, clears Vandrouka cookies, clears Auth.js Google cookie, and invalidates in-flight refresh responses.
- Google OAuth always sends `prompt=select_account`, preventing silent reuse of another Google identity.
- OAuth JWT exchange clears old Vandrouka identity before resolving a newly selected Google account.
- Production requirement: client and server `SERVICE_TOKEN` values must be identical. A mismatch fails closed and blocks Google exchange and Alesya/RAG calls.

## P2 / Accepted Risks

- Payment/Webpay checkout is the approved unsupported exception.
- Client audit has seven moderate transitive advisories: Payload migration tooling uses old development-only esbuild packages; ExcelJS pulls an old UUID version. No high/critical production advisory remains. Server audit is clean; landing has one low `tsx` development advisory.
- Existing client lint produces warnings but no errors. Landing bundle is about 611 kB and should be code-split after release-critical work.
- WebKit Playwright cannot navigate even a control site on this Mac runtime. Real Safari/iPhone verification remains required.
- Google OAuth provider and generated callback URL pass locally. Full consent/callback/account-linking remains blocked by the Google Cloud redirect allowlist and requires a disposable Google account after that configuration is changed.
- Tavily is absent from supplied env files, so fresh web-search behavior was not live-tested locally.

## Production Snapshot

- `https://beltripplanner.com/ru/auth`: HTTP 200 with valid TLS.
- `https://app.beltripplanner.com/ru/auth`: certificate hostname mismatch; insecure request reaches HTTP 200.
- Public safe API checks: 10 passed, 1 failed (security headers), authenticated suite skipped.
- Public provider checks: Google configured; Yandex station and route endpoints 404 on deployed runtime.

## Required Release Sequence

1. Restore SSH access and record deployed commit/environment key names without values.
2. Back up PostgreSQL and uploads; restore both into temporary targets.
3. Fund/verify OpenRouter, align `SERVICE_TOKEN`, configure Resend/SMTP sender, and add Tavily if live web search is required.
4. Fix `app` TLS/Nginx, deploy the tested commit, run migrations, rebuild client/server/landing, restart PM2.
5. Run `qa:release` with three disposable accounts and `QA_TEST_EMAIL`; complete real Google OAuth and Safari/iPhone checks.
6. Verify invite-through-auth, two-browser WebSocket/Alesya visibility, service worker update, PM2/Nginx logs, PostgreSQL connections, and provider errors.
7. Observe for 60 minutes. Release only with zero P0/P1 defects.
