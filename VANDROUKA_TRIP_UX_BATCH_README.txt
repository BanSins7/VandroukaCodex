BELTRIP / Vandrouka — Trip Workspace UX batch

This is an incremental patch. Extract it over C:\vandrouka and replace files.
No SQL migration is required.

Included fixes:
1. Notification cards are visually separated with spacing/borders.
2. Trip Locations has a category dropdown before the city dropdown.
3. Restaurant route cards no longer use the F marker.
4. Free-day stops have no Yandex/external-map action, including route export filtering.
5. Meals/accommodation/custom service stops can be removed directly from the route; free-day remains protected. Canonical attractions still remove their catalog selection.
6. Changing trip dates rebuilds route/calendar server-side; the calendar is clamped to the actual trip range and legacy overlong calendars repair on read.
7. Calendar route events use canonical stored catalog photos when available, including existing calendars.
8. Clicking a route leg allows choosing transport and recalculates distance/time, persists it, and updates the map.
9. Short route legs (<= ~2 km) offer/auto-use walking inside route construction without changing the global preferred transport.
10. Alesya chat follows new messages/typing automatically so the latest response is visible.

Checks after extraction:

Backend:
  cd C:\vandrouka\server
  npm run type-check
  npm run build

Frontend:
  cd C:\vandrouka\client
  npm run check:i18n
  npm run type-check
  Remove-Item -Recurse -Force .next,.next-dev -ErrorAction SilentlyContinue
  npm run build:prod

Static regression checks:
  cd C:\vandrouka
  node qa\verify-trip-workspace-ux-batch.mjs
  node qa\verify-catalog-photo-route-empty-hotfix.mjs
  node qa\verify-ui-cms-share-hotfix.mjs
  node qa\verify-platform-completion-5-8.mjs
  node qa\verify-production-runtime-fixes.mjs

Manual smoke checklist:
- Notifications: visible gap/border between each notification.
- Locations: category dropdown appears left of city; category+city+search combine correctly.
- Route: no F restaurant marker; free day has no external/Yandex map action and no Delete.
- Route: lunch/dinner/accommodation/custom service stop can be deleted; calendar updates after delete.
- Dates: set the trip end date to Aug 17 and save; calendar shows only the trip date range, not Aug 18-21.
- Calendar: real attraction events show the same canonical catalog photo when one exists.
- Route leg: click its transport/time block, switch Drive/Bus/Train/Transit/Walk when available; time/distance and map recalculate.
- Short nearby leg: walking is offered and generated short legs use walking automatically.
- Alesya: send a message near the bottom; the panel follows the typing indicator and the new answer automatically.
