# Responsive block 3 — personal dashboard
Date: 2026-10-13. Branch: `feature/mobile-tablet-dashboard-20261013`.
Base: `94856968` (responsive block 2).

## Included
- Personal `/dashboard/trips`, friends, news: compact navigation and 2-column tablet / 1-column phone trip cards, safe-area insets and reachable mobile actions through 1024px inclusive. Added accessible friend and delete dialogs.
- Profile overview, edit, privacy, security, notifications, billing and support: mobile bottom navigation, long text wrapping, 16px controls, accessible touch actions.
- Standalone `/dashboard/settings`: compact tab strip through 1024px, safe confirmation dialogs with focus/Escape, accessible password forms and input icon hit targets.
- Notifications: single stacked-overlay contract, focus management and keyboard-operable notification action with mobile-height scrolling.
- Groups messenger: responsive 1024px cutoff aligned across chat sidebar, switcher and context panel; context sheet and group invite panel with accessible dialog behavior.
- Estimates, subscription billing, trip selector and switcher: local table scroll, small-viewport charts, 44px touch targets.
- Kept route maps, detailed trip-workspace content, back-end API, migrations and production workflow unchanged.

## Verification
Static source checks: `node qa/verify-dashboard-responsive.mjs` (also registered in production static QA).
Browser matrix: `qa/e2e/dashboard-responsive.spec.mjs`, 320/360/390/600/768/820/1024/1025 px, requires disposable credentials.
Build checks before merge:
```bash
npm --prefix server run build
npm --prefix client run type-check
npm --prefix client run build
node qa/verify-dashboard-responsive.mjs
npx playwright test qa/e2e/dashboard-responsive.spec.mjs
```
Do not merge until real WebKit/Safari iPhone, Android, iPad and landscape keyboard UX are tested; source changes do not establish browser correctness.

## Explicitly excluded
Leaflet, route visualization, completed map blocks, backend and database, billing integration/provider functionality. Detailed trip workspace screens are a separate block.
