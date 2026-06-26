# Vandrouka Current Handoff

Last updated: 26 June 2026

## Snapshot

- Repository: `https://github.com/ChunChunMaruOfficial/vandrouka`
- Local path used for current work: `/Users/imjustchilling/Desktop/Vandrouka`
- Branch: `main`
- Base commit before current uncommitted work: `5d07d01`
- Worktree is intentionally dirty. Do not discard or reset it.
- Current dev URL: `http://localhost:3000`
- Current UI test route: `http://localhost:3000/ru/dashboard/chat`

Use `git status --short` for the authoritative file list. At this snapshot,
changes span client UI, chat, groups, booking, transport, OTP tooling, docs, and
tests. New agents must treat all present modifications as intentional.

## Completed work

### Chat and groups

- Group chat sending, quick questions, polls, voting, reactions, and mentions now
  work through a local persistence fallback when the remote API/WebSocket is
  unavailable.
- Chat opens fullscreen where required and avoids mobile panel overlap.
- AI guide is visible as a mention target; paid access is enforced when used.
- Poll contrast, delete controls, composer sizing, notices, and mobile layout were
  corrected.
- Group trip dates and organizer comments are separate sections.
- Generic trip-description editing was removed from the date editor.
- Member preference fields have clear rectangular boundaries, no horizontal
  growth, and vertical-only textarea resizing.

### Planner, itinerary, and map

- Empty itinerary columns are valid droppable targets.
- Planner-selected activities are resolved reliably into the itinerary.
- Mobile planner search is hidden and touch targets/layout were improved.
- Place modal selected action reads `Удалить из маршрута`.
- Map mobile controls/panels were adjusted to prevent overlays and clipping.
- Leaflet map loading in chat is client-only to prevent `window is not defined`
  during server rendering/build.

### Checklist

- Duplicate task creation was removed.
- Toggle/delete operations use stable IDs and update the intended task only.
- Completed and pending tasks no longer cross-delete or cross-toggle.
- Delete controls are larger and more visible.

### Profile, navigation, and settings

- Old profile popup was removed from the app shell.
- Desktop profile and mobile profile row route to Settings.
- Duplicate Settings entry in mobile More menu was removed.
- Subscription cards in Settings are wider, centered, wrapping cards; mobile
  cards remain full width.

### Booking and Escort

- Flight, hotel, and transfer date inputs reject past dates.
- Return/check-out dates cannot precede departure/check-in.
- Escort request fields carry booking details and required contact information
  through the existing request flow.
- Minsk-to-Belarus-city journeys now open Belarusian Railway and Ticketbus rather
  than malformed airline URLs.
- International journeys retain Aviasales search.
- Upgrade actions now navigate to the tariff page instead of doing nothing.
- Hotel search includes official accommodation directories and national-park
  stays.

### Alesya and RAG

- All Alesya API routes were migrated from Groq to a shared server-only
  OpenRouter client.
- Normal chat uses Gemini 2.5 Flash-Lite; structured route generation uses Gemini
  2.5 Flash.
- Added lexical RAG retrieval with exact source URLs for national tourism,
  Belarus Travel, all four national parks, Berezinsky Biosphere Reserve,
  transport, certified accommodation, and official event calendars.
- Group chat accepts `@Алеся`, `@Alesya`, `@AI`, `@AI Гид`, and `@AI Guide`.
- AI replies persist locally when the remote trip-message API is unavailable.
- Direct city route guard removes unrelated places. A Minsk-Brest request is
  constrained to Minsk and Brest-area points.

### Events

- Added `/dashboard/events` with upcoming-event cards, region/search filters,
  official source links, and `.ics` calendar export.
- Event navigation is available from the dashboard More menu.

### Public transport

- Browser no longer calls OTP directly.
- Added `/api/routing/transit` same-origin gateway using private `OTP_URL`.
- Removed dead OTP 1.x REST fallback; OTP 2.8+ Transmodel GraphQL is required.
- Added `/api/geocode` server gateway.
- Transit failure states distinguish missing/unavailable/no-route conditions.
- Driving fallback is explicitly represented as driving.
- Added four transport regression tests.
- OTP Belarus setup now has Windows and Unix scripts/configuration.
- GTFS preparation fixes timezone/date/duplicate-stop issues enough for graph
  generation, but data remains synthetic and non-authoritative.

### Mobile adaptation

- Modal, notification, QR, PDF, map, chat, poll, group, checklist, itinerary, and
  planner layouts received overflow, safe-area, height, wrapping, and touch-target
  fixes.
- Fixed panels/cards that clipped content or overlaid controls on narrow screens.
- Avoided horizontal scrolling in member preference fields.

## Documentation created or updated

- `AGENTS.md`: canonical safe-change instructions.
- `CLAUDE.md`: redirect to canonical instructions and this handoff.
- `PROJECT_HANDOFF.md`: this current-state snapshot.
- `PROJECT_AUDIT.md`: full architecture/code-quality audit.
- `TRANSPORT_AUDIT.md`: transit root causes and implemented architecture.
- `DEPLOYMENT.md`: branch and production deployment safety.
- `client/README.md`: current local/production setup.
- `tools/otp-belarus/README.md`: OTP setup and operation.

## Latest validation

Passed during current work:

- TypeScript: `tsc --noEmit`
- i18n dictionary checker
- changed SCSS module compilation
- `git diff --check`
- production Next.js build, including all 43 static pages
- transport, route-guard, and booking URL tests: 9/9
- HTTP checks:
  - `/ru/dashboard/chat` returned 200
  - `/ru/dashboard/settings` returned 200
  - `/ru/dashboard/booking` returned 200
  - `/ru/dashboard/events` returned 200
  - `/api/auth/session` returned 200 when local `AUTH_SECRET` was supplied
  - OpenRouter streaming chat, group chat RAG, and route generation returned
    successful live responses

Production build emits existing lint warnings but no build errors. See
`PROJECT_AUDIT.md` for technical debt.

## Runtime caveats

- Auth.js returns `MissingSecret` unless `AUTH_SECRET` is configured.
- Alesya requires server-side `OPENROUTER_API_KEY`. The key currently used for
  local testing lives only in ignored `client/.env.local`; production must set a
  rotated key in its secret manager.
- Start local dev with a real `.env.local`, or use an ephemeral development
  secret in the shell. Never commit it.
- Running production build while dev server is active corrupts/replaces dev
  `.next` artifacts. Stop dev before building, then restart it.
- The separate production API, PostgreSQL, AI providers, OTP, OSRM, and Nominatim
  remain external operational dependencies.
- Public transit routing is operational but only as accurate as the bundled
  synthetic GTFS. Official/current timetable data is still needed.

## Safe next-agent startup

```bash
cd /Users/imjustchilling/Desktop/Vandrouka
git status --short
git diff --check
cat AGENTS.md
cat PROJECT_HANDOFF.md

cd client
npm run type-check
npm run check:i18n
npm run test:transit
npm run test:route
npm run test:booking
```

Before `npm run build`, stop any active dev process. Restart dev afterward with
`AUTH_SECRET` configured.

## Recommended next steps

1. Visually smoke-test every dashboard route at common mobile widths with a real
   authenticated account and representative trip/group data.
2. Add integration tests for chat fallback, checklist IDs, itinerary DnD, and
   booking date validation.
3. Reconcile `main` and `deploy` through reviewed commits.
4. Replace synthetic GTFS with an official/current timetable source and schedule
   OTP graph rebuilds.
5. Handle dependency advisories in a separate upgrade branch.
