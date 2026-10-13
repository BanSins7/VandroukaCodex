# Responsive block 6 — administration and CMS

Date: 2026-10-13
Based on `feature/mobile-tablet-alesya-20261013` / PR #6.
Working branch `feature/mobile-tablet-admin-cms-20261013`.

## Covered surfaces
- Custom BELTRIP admin: dashboard, metric charts, quick actions, users, trips, catalog, photo upload, messages/moderation, grouped participants/friends, audit history, billing tables, profile and standalone admin login.
- Native Payload collections: Pages, Page Blocks, Blog Posts, Events, Media, Site Settings/Texts/Links. Controls and tables are adapted through scoped admin.css without changing collection schema or editorial permissions.
- Phone and tablet ranges: 320/360/390/600/768/820/1024/1025 px. Custom tables and JSON code scroll locally; doc-level horizontal overflow should remain absent.

## Corrections
- Responsive card/toolbar/grid layouts, font-size >=16px on mobile inputs, tap controls >=44px, long text wrapping, safe-area/viewport-height drawer positioning, media chooser accessibility, image preview sizing and graceful reduced motion.
- Operational table has an accessible labelled scroll region; search has correct semantics and label.
- Catalog and user editors, JSON details, moderation and audit drawers use the shared accessible overlay: Escape, Tab containment, focus restoration and body scroll lock. Backdrop closes only on direct backdrop click, reducing accidental dismissal from inner content gestures.
- No changes to authentication, authorization, catalog publication validation, media storage semantics, RAG, backend, database or deployment.

## Run before merging
```bash
node qa/verify-admin-responsive.mjs
node qa/run-production-static.mjs
npm --prefix server run build
npm --prefix client run type-check
npm --prefix client run build
npx playwright test qa/e2e/admin-responsive.spec.mjs
```
Authenticated Playwright requires disposable `QA_ADMIN_EMAIL`, `QA_ADMIN_PASSWORD`, a staging DB with representative content, and appropriate content/moderation roles. Do not conduct publish/delete operations against production. Manual acceptance: iPhone Safari, Android Chrome, iPad Safari, landscape + software keyboard, native Payload menu, long text, locale values, media upload error handling, publication actions (on staging only), tab/focus order, and desktop regression at 1025/1440.

Source contract checks verify code patterns but do not demonstrate successful builds or browser operation. Keep this PR as draft pending validation.
