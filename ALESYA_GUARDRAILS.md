# Alesya Guardrails

Purpose: keep Alesya, route generation, calendar, budget, and chat actions consistent across agents.

## Ownership Rules

- Route generation owns route stops, route legs, route stop types, route timing, and generated route placeholders.
- Calendar sync mirrors route state. Calendar must not invent route semantics that route generation cannot persist.
- Budget sync mirrors confirmed or meaningful estimated costs. It must not count planning prompts or fake placeholders as real spend.
- Widget actions must be executable through typed payloads or hidden. Never show a success button that only toasts.
- Alesya prompts may suggest, clarify, or emit action blocks. They must not invent confirmed prices, booking availability, opening hours, or coordinates.

## Hard Invariants

- No repeated generic hotels/restaurants just to fill days. If route content ends before trip dates, show free-day planning prompts or ask user to add places.
- No fake prices. Use confirmed data, explicit fallback estimate labels, or say price must be checked.
- No local-only AI answers in live trips. If group chat persistence fails, show visible failure and do not pretend other members saw reply.
- No `[0,0]` coordinates and no Minsk fallback coordinates for arbitrary stops.
- No non-executable widgets. Buttons need a real handler and valid payload.
- Foreign cities are allowed only as departure, return, pickup, or transit points. Tourist POIs remain Belarus-only.
- Dynamic services (hotels, restaurants, cafes, gas stations, pharmacies, transport schedules) must be route-aware and source-backed where possible.

## Current Fix Logic

- `server/src/trips/routeEnhancements.ts`
  - Schedules attractions first, then derives active route days from real attraction days.
  - Adds meals only on active days.
  - Adds accommodation only before another active route day and caps repeated same-area fallback nights.
  - Adds `free-day` planning prompts for empty days instead of filling them with hotels/restaurants.

- `server/src/trips/budgetSync.ts`
  - Skips `free-day` and user-choice planning prompts in generated budget expenses.
  - Still counts meaningful generated estimates after route guardrails prevent runaway duplicates.

- `client/src/lib/alesyaChatReply.ts`
  - Runs deterministic route-action parsing before LLM for add-stop and pickup/transit cases.
  - Uses hidden `ACTION` blocks for executable changes.
  - Shows visible error when live AI reply cannot be saved for group.

- `client/src/lib/alesyaActions.ts`
  - Applies only stops with valid coordinates.
  - Supports `add-transit-stop` for pickup/transit cities outside Belarus.

- `client/src/lib/tripChatCardActions.ts`
  - Resolves catalog coordinates before appending card-selected stops.
  - Rejects route apply payloads without stops.

- `client/src/components/trip-workspace/chat/AlesyaMessageCards.tsx`
  - Hides route apply button when route widget has no executable stop payload.
  - No handler means no fake success toast.

## Future Agent Checklist

- Before changing Alesya, read this file and update it in same commit.
- If adding widget: define payload, validation, handler, success/failure text, and test case.
- If adding route stop type: confirm calendar render, budget sync, map render, and booking logic.
- If changing prompt: keep internal instructions English/Russian mixed as existing, but output must follow locale.
- If changing fallback estimates: mark as estimated and keep source visible.
- If adding web/live source: never mix political/news sources into hotel/transport/resource widgets.

## Required Smoke Tests

- 14-day trip with 3 attractions: no long stack of same city accommodation.
- First chat message `@Алеся, что посмотреть завтра?`: useful answer, not generic intro.
- `@Алеся, добавь еще 20 дворцов булгаковых`: no dead widget; asks to choose exact valid place or shows suggestions.
- `@Алеся, заберем друзей из Ташкента и Москвы`: transit pickup points handled separately from Belarus POIs.
- Route widget without coordinates: no apply button.
- Live chat AI persist failure: user sees failure, not local-only assistant answer.
