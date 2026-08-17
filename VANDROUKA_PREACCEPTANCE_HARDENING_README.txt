BELTRIP / Vandrouka — PRE-ACCEPTANCE HARDENING
Date: 2026-08-16

Purpose
-------
This patch is a customer-visible pre-acceptance hardening pass over the fresh project archive.
It is intentionally NOT a formal item-by-item reconciliation against the customer's technical specification.
Existing working business rules were kept intact; the focus is visible/runtime reliability and obvious acceptance risks.

Main fixes
----------
1) Calendar -> route targeting
- "Open in route" now carries the exact route stop id from the clicked calendar event.
- Route view reads focusStop, selects that exact stop and scrolls its card into view.
- Legacy/local calendar route ids are handled.

2) Calendar event type "Note"
- "Note" was removed from the client calendar event contract and create options.
- Server hides legacy persisted note events.
- Server rejects creation/update of new calendar note events.
- Related calendar locale labels were removed in RU/EN/BE/ZH.

3) Free day on route map
- free-day placeholders are filtered out before rendering the route map.
- free-day cannot become the focused map stop.
- whole-route external map export also ignores free-day.
- origin synthetic leg targets the first real stop, not a free-day placeholder.

4) Calendar time editing
- Event detail modal now contains a time input and Save time action.
- Time is optimistically updated in the calendar and persisted as start_time.
- Route/calendar sync uses persisted start_time when updating route stop chronology.
- On failure the UI rolls back and shows a localized error.

5) Group chat scrolling / Alesya typing
- Chat scrolls its own message container instead of using scrollIntoView on the page.
- Sending a message no longer shifts the surrounding page upward when chat history is long.
- "Alesya is typing" is switched on immediately for an Alesya mention, before async send/reply work.
- Typing indicator keeps the chat pinned to the bottom.
- Emoji popover is bounded to the mobile viewport.
- Mention suggestions now work via normal click/keyboard activation while preserving input focus.

6) Customer-visible navigation and controls
- App shell chat/map/budget navigation resolves to the active trip workspace instead of stale generic routes.
- Group context links point to the current trip.
- Smart Tips no longer render dead/no-op CTAs; only real actions are shown.
- Settings tour/start flow points to onboarding rather than a stale chat route.
- Estimates/profile route buttons open the active trip route where available.
- Blog "Read more" controls now have explicit actions.
- The dead newsletter subscribe control was removed until a real subscription backend exists.
- An unavailable public-transport source is rendered as informational text, not a dead disabled button.

7) Profile / danger area
- Removed editable-looking profile fields whose values were not actually persisted.
- Account deletion now calls the real authenticated DELETE /auth/me endpoint.
- Delete loading/error states are visible.
- "Log out all devices" wording was corrected to the actual current-session behavior.
- Pre-delete export filename uses BELTRIP branding.

8) Landing / branding / public shell
- BELTRIP branding is used in active customer-facing landing/onboarding/admin/email areas touched by this pass.
- Main landing header has the four supported languages and one clear account CTA.
- Planner/account links are locale-aware.
- Footer privacy/terms/cooperation links are real links instead of placeholders.
- Fake placeholder company phone was removed instead of inventing customer data.
- Public error text no longer tells customers to run backend developer commands.

9) PWA/offline polish
- PWA start_url now points to /dashboard/trips instead of the stale generic chat route.
- Offline page shows BELTRIP, current navigation and truthful offline wording.
- Service-worker cache version was bumped so stale offline HTML is replaced.
- Added conventional /favicon.ico to avoid a common harmless-but-noisy browser 404.

10) Billing acceptance polish
- Tester tools are hidden in ordinary customer view and only reveal with the explicit tester query switch.
- Normal billing/tariff copy avoids mock/sandbox/developer jargon.
- Real WebPay behavior was NOT invented or bypassed; production payment integration still waits for customer/provider data.

11) Expected fallback/runtime noise
- Normal Yandex map fallback no longer emits scary console noise or performs an unnecessary geocode probe.
- Normal local chat/provider fallback noise was reduced without suppressing genuine errors.

Static verification completed
-----------------------------
Current dedicated/current-contract checks:
- pre-acceptance hardening: 44/44 PASS
- platform completion: 25/25 PASS
- trip workspace UX: 18/18 PASS
- calendar/route/location: 15/15 PASS
- UI/CMS/share hotfix: 11/11 PASS
- five-fixes/current behavior: 33/33 PASS
- billing foundation: 68/68 PASS
- Alesya strict contract: 19/19 PASS
- Alesya final grounding: 14/14 PASS
- responsive static contract: 42/42 PASS
- production runtime fixes: 13/13 PASS
- trip reminders: 23/23 PASS
- pgvector/RAG: 23/23 PASS
- Belarus.travel cleanup: 5/5 PASS
- Belarus.travel recovery: 11/11 PASS
- Belarus.travel recovery v3.2.3: 5/5 PASS

Additional source checks:
- RU/EN/BE/ZH dictionaries are complete and duplicate-free.
- hardcoded JSX/UI text checker passes.
- 616 TS/TSX source files parse with 0 syntax diagnostics.
- 58 MJS scripts parse with node --check.
- active client TSX scan found 0 inert customer-facing buttons after the fixes.
- concrete local image/font/icon references resolve; no missing public asset was found.
- no literal href="#" dead links remain in active client/landing source.

Build/type-check note
---------------------
The uploaded lightweight archive intentionally did not contain the real dependency tree. A dependency install inside the sandbox could not be completed, so a genuine Next/React semantic type-check and production build cannot be claimed for this patch.
The source-level checks above pass, but run the real project toolchain locally after applying the patch:

  cd C:\vandrouka\client
  npm run type-check
  Remove-Item -Recurse -Force .next,.next-dev -ErrorAction SilentlyContinue
  npm run build:prod

  cd C:\vandrouka\server
  npm run type-check

Do not treat a source parser pass as a replacement for the local build.

Still intentionally left for production / customer data
--------------------------------------------------------
- real WEBPAY sandbox/Shop ID/secret/current provider contract and E2E payment test
- final BYN tariff prices
- company/legal requisites and actual company contact phone
- final refund procedure and fiscal receipt/check responsibility
- production domain/env/SSL/WSS configuration
- production PostgreSQL + catalog/RAG/pgvector migration
- backup automation/30-day retention + restore procedure
- deeper production security hardening and environment/role/header audit
- load test target around 500 concurrent users
- production smoke test
- formal technical-specification reconciliation (separate next step)
