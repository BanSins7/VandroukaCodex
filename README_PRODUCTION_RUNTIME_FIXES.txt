Vandrouka production runtime fixes

Fixes included:
1. Notifications 404: keeps/mounts /api/notifications and unread-count route; includes migration 043.
2. Yandex transport 404: browser now calls canonical /remote-api/transport/yandex/route; Express exposes /api/transport/yandex/route.
3. Yandex station resolution: prefers settlement/city Yandex code before an arbitrary station code.
4. Alesya provider reliability: OpenRouter provider fallbacks enabled; chat no longer over-restricts parameter-compatible providers; provider status is logged on failure.
5. Group-chat WebSocket: repeated connect calls no longer close a CONNECTING socket.
6. Shared budget visibility: normal trip members receive participant_totals and full read-only expense allocations.
7. Participant expense UI: uses the same compact ledger-row layout as Cost details.
8. Invalid refresh token / invite 401 is intentionally NOT touched.

Local verification:
  cd C:\vandrouka
  node qa\verify-production-runtime-fixes.mjs

Then build:
  cd C:\vandrouka\server
  npm run migrate
  npm run build

  cd C:\vandrouka\client
  Remove-Item -Recurse -Force .next -ErrorAction SilentlyContinue
  npm run build:prod

Production deployment MUST restart both server and client after migrations.
The notification 404 on the current live site is expected until the Express server containing the notification route is deployed and migration 043 has run.
