# Runtime safety fixes — 2026-10-14

**Scope:** backend state integrity, permission boundaries, race resistance and silent operational fixes. This patch deliberately contains **no CSS, new UI controls, user-facing navigation, or WebPay changes**.

## Implemented

- Locale-prefixed admin and Payload routes are checked against the same IP allowlist as unprefixed routes, before rewrite.
- AI middleware's in-memory IP counter has a hard upper bound and evicts expired entries.
- Only organizers may PATCH trip settings. Members retain existing cooperative write permissions while closed groups deny all writes, including tasks, booking, polls and creation state.
- Local paid shortcut cannot grant a paid subscription if `APP_ENV` or `NODE_ENV` is production, irrespective of localhost hints.
- Bookings create, update and delete are enclosed in single database transactions together with mirrored expense updates and route-derived calendar reconstruction. The budget mirror helpers are transaction-aware; notifications occur after commit.
- Simultaneous task creation locks the trip row before assigning `position`.
- Chat read marks only move to newer messages, never backwards after stale requests.
- A delayed session bootstrap can no longer restore an identity after logout or account change.
- Caller AbortSignal is forwarded through client HTTP timeout/retry logic.
- Currency change relies on the budget endpoint's existing atomic update of `trips.currency` and `trips.total_budget` instead of issuing a second PATCH. Zustand state follows the successful save.
- AI intent classification refuses oversized message payloads.
- `qa/verify-runtime-safety.mjs` is added to mandatory production static QA.

## Intentional exclusions / outstanding work

- **WEBPAY: unchanged, deliberately excluded by user.**
- Full route versioning with stale-writer `409` requires client reconciliation, so was not applied silently.
- Hard validation of days/times on existing routes needs evidence that guest/onboarding routes never send an origin with day 0 or empty time.
- Calendar dialog/error and budget optimistic rendering changes were deferred because they alter visible UI behavior.
- Participant transfer/budget atomicity requires shared transactional service orchestration; existing self-healing path remains unchanged.
- AI entitlement policy and paid classifier availability were not changed: this would alter product access.
- Adding browser E2E as a production deployment gate requires isolated QA database and credentials; do not run write tests against production.
- Dependency upgrades are a separate audited change; no `npm audit fix --force`.

## Required checks on a release integration branch

```powershell
node qa/run-production-static.mjs
npm --prefix server run type-check
npm --prefix server run build
npm --prefix client run type-check
$env:PAYLOAD_SECRET = "ci-only-payload-secret-not-for-production"
$env:DATABASE_URL = "postgresql://beltrip_ci:beltrip_ci@127.0.0.1:5432/beltrip_ci"
npm --prefix client run build
```

Both build steps and QA must pass before commit/push. Do not use these example credentials in production.

Add isolated DB integration tests for: (1) unauthorized member/closed-group write requests, (2) forced booking-sync failure proving full SQL rollback, (3) two simultaneous task writes, (4) out-of-order read cursors, (5) concurrent session/logout, and (6) admin locale path with disallowed IP.

## Integration

The Codex source branch is descended from `090df35d`, while production `origin/deploy` is `c60eef8` (its only additional change fixes `useRef` and static QA). Cherry-pick this fixes commit onto a fresh local branch based on **updated `origin/deploy`**, verify, then publish via the normal deploy procedure. Never merge the ancestor Codex deploy branch into the production branch or force-push.
