# Responsive block 5 — Alesya assistant and recommendation cards
Date: 2026-10-13
Branch: feature/mobile-tablet-alesya-20261013
Based on block 4 commit b2eeb2f9.

## Scope
- Shared AlesyaWidget (dashboard, onboarding and trip): mobile sheet with actual VisualViewport keyboard offset, safe-area control heights and 16px text entry, touch-sized send/prompt chips, overflow-safe Markdown tables/long words, reduced-motion mode.
- Accessible modal behavior only for **floating** assistants (role=dialog, aria-modal, shared Escape/focus trap); **embedded** assistants remain ordinary labelled regions and never lock background scrolling.
- Conversation log is announced politely and errors as alerts. The message list stays at the reader's scroll position when they scroll up to review an earlier answer; returns to bottom on send/prompt/open.
- Trip assistant standalone layout and subscription paywall spacing/long locale strings, no payment logic changes.
- Alesya recommendation widgets: hotel carousel, excursion/product cards, budget breakdown rows, transport choices, activity/quick pick grids, bookings, source links, route summary widgets; wrapping, local horizontal scroll and touch controls on 320–1024px.
- Deliberately did not change model providers, prompts, conversation APIs, billing state, map implementations, database, routes or notifications.

## QA
New required static suite: `node qa/verify-alesya-responsive.mjs`, hooked into `qa/run-production-static.mjs`.
Browser matrix: `qa/e2e/alesya-responsive.spec.mjs` widths 320/360/390/600/768/820/1024/1025 and ru/en/be/zh; prepaid assistant or subscription paywall supported.
Requires QA_ORGANIZER_EMAIL, QA_ORGANIZER_PASSWORD, QA_RESPONSIVE_TRIP_ID.

Before merging:
```bash
node qa/verify-alesya-responsive.mjs
npm --prefix server run build
npm --prefix client run type-check
npm --prefix client run build
npx playwright test qa/e2e/alesya-responsive.spec.mjs
```
Extra manual QA (required): real Safari iOS + Android Chrome + iPad, portrait/landscape, full OS keyboard resize, external floating overlays and focus restoration, quick chip scrolling, long tables/URLs, message history with user scrolled up, slow AI response/timeout, actual recommendation card activation, and dark theme. Source-level checks are not equivalent to executing these tests.
