BELTRIP / Vandrouka — responsive hardening according to TЗ

Scope
- Public screens: landing, catalog/events, About, tariffs, blog, FAQ, contacts, planner/auth/register.
- Personal account: dashboard, groups/routes, group management, activities/locations, interactive route/map, estimate/budget, chat+Alesya, calendar, settings/profile/tariff/billing.
- Onboarding and common modal/drawer/notification/QR flows.
- Payload admin/CMS.
- Separate marketing landing under server/landing.

Target viewport matrix
320x720, 360x800, 390x844, 768x1024, 1024x768, 1440x900, 1920x1080.

Static check
  cd C:\vandrouka
  npm run qa:responsive:static

Automated browser check (platform must be running)
  cd C:\vandrouka
  $env:QA_BASE_URL="http://127.0.0.1:3000"
  npm run qa:responsive

Authenticated responsive matrix (optional, recommended)
  $env:QA_ORGANIZER_EMAIL="your-test-user@example.com"
  $env:QA_ORGANIZER_PASSWORD="your-test-password"
  $env:QA_RESPONSIVE_TRIP_ID="existing-trip-id"
  npm run qa:responsive

Production build checks
  cd C:\vandrouka\server
  npm run type-check
  npm run build

  cd C:\vandrouka\client
  npm run check:i18n
  npm run type-check
  Remove-Item -Recurse -Force .next,.next-dev -ErrorAction SilentlyContinue
  npm run build:prod

Manual acceptance
- Chrome DevTools -> Ctrl+Shift+M.
- Check 320, 360, 390, 768, 1024, 1440, 1920 widths.
- There must be no whole-page horizontal scrolling.
- Drawer/bottom navigation remains reachable and does not cover critical controls.
- Cards/forms/buttons stay within viewport; form text is readable and mobile inputs do not trigger unwanted iOS zoom.
- Tables (tariffs/admin) scroll inside their own wrapper instead of widening the page.
- Maps keep usable height and controls remain reachable.
- Chat composer stays visible; messages wrap; chips scroll locally.
- Modals/drawers/QR/notifications fit into the viewport and respect safe-area.
- At 320px all primary actions remain tappable and labels do not overlap.
