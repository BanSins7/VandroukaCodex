Vandrouka incremental patch — calendar / route / locations

Apply over the current C:\vandrouka after the previous UX patches.
No SQL/Payload migration is required.

Fixes:
1) Free-day placeholders and their transport legs are not shown as calendar activities.
2) Free-day route card has no overflow menu/time-edit entry; copy is shortened to “shorten trip dates”.
3) Calendar catalog photos resolve through the same backend API base as location cards.
4) Duplicate location cards are collapsed by normalized name + ~100 m coordinate cell, preferring selected/photo-backed records.
5) Manual calendar activities that become route points now use a second-step map picker. The map fits current trip stops first; the clicked coordinate is persisted into the route.
6) Includes the Map -> MapIcon alias correction so native new Map(...) is not shadowed by lucide-react.

Verification:
  cd C:\vandrouka\server
  npm run type-check
  npm run build

  cd C:\vandrouka\client
  npm run check:i18n
  npm run type-check
  Remove-Item -Recurse -Force .next,.next-dev -ErrorAction SilentlyContinue
  npm run build:prod

  cd C:\vandrouka
  node qa\verify-calendar-route-location-fixes.mjs

Restart both backend and frontend after the build.

Manual smoke:
- Calendar: days with only “День свободен” are empty (no free-day card, no transport-to-free-day card).
- Route: free-day card has no “...” menu and its text only asks to shorten dates.
- Calendar attraction cards show the same stored photos as Locations.
- Locations: duplicate physical place cards disappear.
- Calendar > Add event: for activity/walk/route-stop/restaurant/fuel, press Create -> map opens near the trip -> click a point -> Confirm -> the point appears in the route. Note events do not require a map point.
