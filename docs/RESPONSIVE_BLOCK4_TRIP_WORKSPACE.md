# Responsive block 4 — trip workspace (non-map sections)

Date: 2026-10-13
Base: `feature/mobile-tablet-dashboard-20261013`, commit `fb3f4f7f`.

## What changed
- Workspace shell and its responsive context now align at 1024px inclusive, matching global dashboard breakpoints. Sidebar becomes off-canvas and a mobile/tablet trip header is available. Menu remains inert until opened; focus and Escape use the existing accessible overlay helper.
- Calendar: touch-sized navigation and event dismissal, horizontally scrollable/snap-friendly week, keyboard-focusable week region, better text handling. dnd-kit sensors and all calendar event state/API calls remain untouched.
- Budget: single-column tablet cards, narrow form controls, 16px iOS numeric inputs, tap-sized shortcuts/edit/delete, wrapped ledger and modal action buttons. No formulas, rounding, allocations or API behavior changed.
- Group: responsive member cards, invitations, pending approvals and member action controls; readable long names/emails, safe-area invite sheet, accessible delete-email labels. Roles, permission checks, lifecycle and sharing untouched.
- Chat: compact header/navigation, participants sheet follows 1024px boundary, Escape/focus trapping, 16px message composer and 44px touch targets. Message protocol, chat AI and costs untouched.
- Trip settings: compact tablet tab navigation, roving keyboard focus via arrows/Home/End, phone-safe dates, section forms and destructive action controls.
- Updated the existing foundation static and Playwright checks that previously asserted obsolete 768px trip drawer behavior.

## Regression QA
`node qa/verify-responsive-foundation.mjs`
`node qa/verify-trip-workspace-responsive.mjs`
`npm --prefix server run build`
`npm --prefix client run type-check`
`npm --prefix client run build`
`npx playwright test qa/e2e/responsive-foundation.spec.mjs qa/e2e/trip-workspace-responsive.spec.mjs`

Browser suite uses `QA_ORGANIZER_EMAIL`, `QA_ORGANIZER_PASSWORD`, `QA_RESPONSIVE_TRIP_ID`.
Matrix: 320,360,390,600,768,820,1024,1025px. Safari iOS / Chrome Android / iPad portrait+landscape, long message typing with virtual keyboard, modal stacking, draggable calendar cards and save flows require real browser visual acceptance.

## Explicit scope exclusions
No files for TripRouteMap/TripRouteView/TripLocationsCatalogMap/TripLocationsView/MapPointCard/route geometry/Leaflet or server/database were modified. This is a source-level implementation; do not treat tests as executed until CI/local QA confirms them. Do not merge to deploy without full regression review and production builds.
