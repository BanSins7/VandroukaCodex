# Vandrouka Agent Guide

This file is the canonical operating guide for coding agents. Read it together
with `PROJECT_HANDOFF.md` before changing code.

## Repository truth

- Active development branch: `main`.
- Production branch: `deploy`. Never develop directly on it.
- Frontend/full-stack app: `client/` (Next.js App Router, React 19, Payload CMS,
  Zustand, SCSS modules, four locales).
- Production Express API is maintained separately. `REPORT.md` is historical and
  must not be treated as the current repository architecture.
- Public transport tooling: `tools/otp-belarus/`.
- Current audits: `PROJECT_AUDIT.md` and `TRANSPORT_AUDIT.md`.
- Deployment process: `DEPLOYMENT.md`.

## Before editing

1. Run `git status --short`. The worktree may contain intentional uncommitted
   changes; never reset, checkout, or overwrite them.
2. Read `PROJECT_HANDOFF.md` and the relevant audit/documentation file.
3. Inspect the component, its SCSS module, store/hook, route handler, and all
   locale keys involved before patching.
4. Preserve existing visual language and responsive breakpoints.
5. Prefer small, targeted patches. Do not perform unrelated cleanup while fixing
   a product issue.

## Safe implementation rules

- Use `apply_patch` for manual edits.
- Keep browser-only APIs behind client boundaries. Leaflet/map code that touches
  `window` must use dynamic import with `ssr: false`.
- Keep OTP private. Browser code calls `/api/routing/transit`; only server code
  reads `OTP_URL`.
- Do not restore the removed OTP 1.x REST endpoint. This project targets OTP
  2.8+ Transmodel GraphQL.
- Keep geocoding behind `/api/geocode`; do not call Nominatim directly from the
  browser.
- Alesya uses the shared server-only OpenRouter client in
  `client/src/lib/server/openrouter.ts`. Never call OpenRouter from browser code
  and never expose `OPENROUTER_API_KEY` through a `NEXT_PUBLIC_` variable.
- Tourism answers use the shared retriever in `client/src/lib/server/rag.ts` and
  curated source records in `client/src/data/tourismKnowledge.ts`. Preserve exact
  source URLs and warn users to recheck mutable schedules, prices, and events.
- Normal chat defaults to `google/gemini-2.5-flash-lite`; structured route
  generation uses `google/gemini-2.5-flash`.
- If transit fails and driving is shown, label the result as driving fallback.
- Group chat supports a local persistence fallback when WebSocket/API service is
  unavailable. Do not reintroduce hard connection gates for sending, polls, or
  reactions.
- AI guide participation in group chat is subscription-gated when invoked, not
  hidden from the mention UI.
- Organizer-only trip notes and trip dates are separate concepts. Date editing
  must not overwrite hidden trip descriptions.
- Checklist operations must use stable task IDs. Never identify tasks by label,
  index, or completion state.
- Itinerary day columns and the unscheduled column must remain real DnD droppable
  zones, including when empty.
- Date inputs must reject past dates and invalid return/check-out ranges.
- Mobile controls should have approximately 40-44px touch targets. Avoid fixed
  heights on content panels and avoid horizontal text/input overflow.
- Textareas for member preferences resize vertically only.
- Profile entry routes to Settings. Do not restore the duplicate profile overlay
  or duplicate Settings row in the mobile More menu.
- The planner search control is intentionally hidden on small mobile screens.
- Selected place action text is `Remove from route` semantics, not `In route`.
- Direct city-to-city routes must pass through `routeGuard.ts`; do not rely only
  on model prompting to exclude unrelated cities.
- Belarus domestic ticket search uses Belarusian Railway and Ticketbus. Do not
  send domestic routes such as Minsk-Brest to an airline search.
- Event records must include an official source and an explicit date. Remove or
  update stale records rather than silently showing expired events.

## Localization

Locales live in:

- `client/src/i18n/locales/ru/translation.json`
- `client/src/i18n/locales/be/translation.json`
- `client/src/i18n/locales/en/translation.json`
- `client/src/i18n/locales/zh/translation.json`

When adding a key, add it to all four dictionaries. Reuse an existing semantic key
when possible. Run `npm run check:i18n` after any locale change.

## Required validation

From `client/`:

```bash
npm run type-check
npm run check:i18n
npm run test:transit
npm run test:route
npm run test:booking
npm run build
```

Also run from repository root:

```bash
git diff --check
```

`npm run lint` currently reports existing warnings but should report no errors.
Do not hide new warnings introduced by your patch.

For changed SCSS modules, direct Sass compilation is a quick syntax check:

```bash
npx sass src/path/File.module.scss /tmp/file.css --load-path=src
```

## Local runtime

Copy `client/.env.example` to `client/.env.local` and fill real local secrets.
At minimum Auth.js needs `AUTH_SECRET`. For a disposable local session, an
ephemeral shell value may be used:

```bash
cd client
AUTH_SECRET=vandrouka-local-development-secret \
NEXTAUTH_SECRET=vandrouka-local-development-secret \
npm run dev
```

Do not commit real secrets.

Important: do not run `next build` while `next dev` is running against the same
`client/.next` directory. The production build can replace development artifacts
and cause missing `vendor-chunks` errors. Stop dev, build, then restart dev.

## Git and deployment safety

- Never use destructive Git commands on the shared worktree.
- Stage only files belonging to the requested change.
- Commit to `main`, then follow `DEPLOYMENT.md`.
- Never push directly to `deploy` or force-push without explicit approval.
- Never commit `.env*`, `.next/`, `node_modules/`, `*.tsbuildinfo`, OTP binaries,
  or generated build output.
- Review `main` versus `deploy` before production merges; histories have diverged
  before and can silently reintroduce regressions.

## Known technical debt

- TypeScript strict mode is disabled.
- ESLint has existing warnings.
- Automated coverage outside transit is limited.
- Current repository GTFS is synthetic and not authoritative real-time schedule
  data.
- Payload/Next transitive advisories and `xlsx` require a separate dependency
  upgrade project, not opportunistic forced upgrades.
