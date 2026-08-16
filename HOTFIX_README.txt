Vandrouka UI/CMS/share hotfix
=============================

This is an incremental patch on top of vandrouka-platform-tasks-5-8.zip.
Extract it into C:\vandrouka with replacement.

Fixes:
1) Landing BELTRIP logo is bounded to a compact header size.
2) Escort tariff: removes the extra "Оставить заявку" link and aligns the main CTA with other cards.
3) CMS resource editor: fixes checkbox layout, recognizes legacy names stored as "????", and lets the admin repair them. Google OAuth also repairs such a damaged stored display name on next login.
4) Trip Settings export cards get spacing between them.
5) Shared-trip and trip-invite URLs prefer PUBLIC_APP_URL over the QA FRONTEND_URL. With the current local env this means port 3000 instead of stale 3100. Next dev build output is also isolated into .next-dev so dev/QA cannot overwrite production .next chunks.
6) Includes the missing TravelRoute type import reported by type-check.

After extracting, stop all frontend Next processes first, then run:

  cd C:\vandrouka\server
  npm run type-check
  npm run build

  cd C:\vandrouka\client
  Remove-Item -Recurse -Force .next,.next-dev -ErrorAction SilentlyContinue
  npm run check:i18n
  npm run type-check
  npm run build:prod

  cd C:\vandrouka
  node qa\verify-ui-cms-share-hotfix.mjs

Then start backend and frontend normally.

Important for item 5:
- Do not keep an old Next dev server on 3100 when testing the canonical app.
- After this patch, newly generated shared-trip / trip invitation links should use PUBLIC_APP_URL (your local value is http://localhost:3000).
- Old links already generated with 127.0.0.1:3100 remain old strings; generate a new link after restarting the backend.
