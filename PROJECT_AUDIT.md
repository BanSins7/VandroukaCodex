# Vandrouka Project Audit

Date: 25 June 2026

## Inventory

- 321 tracked files
- about 47,800 client source lines
- Next.js App Router, React 19, Payload CMS, PostgreSQL, Zustand, Leaflet
- four locales: Belarusian, English, Russian, Chinese
- separate Belarus GTFS dataset and OpenTripPlanner tooling

## Main features

- authentication and profile management;
- AI travel chat and route generation;
- planner, itinerary, map, route alternatives, and public transport;
- group trips, invitations, chat, polls, and participant selections;
- estimates, participant payments, booking links, and exports;
- attractions catalog, blog, saved content, public pages, and Payload admin;
- PWA shell, offline page, responsive layouts, themes, and i18n.

## Documentation findings

- `REPORT.md` describes an Express `server/` tree not present in this repository.
- `DEPLOYMENT.md` confirms production server is maintained separately.
- `REPORT.md` is a historical deployment report, not current architecture truth.
- Client README previously required browser-visible OTP URL; transport now uses
  private server-side gateway.
- `main` and `deploy` contain materially different histories. Several fixes exist
  only on `deploy`, creating regression risk when features are developed on `main`.

## Code quality findings

- production build passes;
- TypeScript passes, but `strict` is disabled;
- i18n dictionaries are complete and duplicate-free;
- ESLint reports 127 warnings and zero errors;
- transport now has four regression tests; most other features have no automated
  test coverage;
- several large components exceed 800-1,000 lines and mix data, state, and UI;
- browser-facing code still depends on public OSRM for driving routes;
- external AI, Nominatim, OSRM, database, and separate Express server remain
  operational dependencies.

## Dependency findings

`npm audit --omit=dev` reports 15 advisories: 12 moderate and 3 high.
High findings involve transitive `undici` through Payload and direct `xlsx`.
`xlsx` has no available npm audit fix. Suggested forced fixes change major or
out-of-range packages, so they require a dedicated upgrade and regression pass.

## Priority follow-up

1. Reconcile `main` and `deploy` through reviewed commits instead of ad-hoc copies.
2. Add official/current transit timetable source and scheduled OTP graph rebuild.
3. Add route-handler integration tests with a real OTP fixture.
4. Upgrade Payload/Next dependencies in a separate branch and replace or isolate
   vulnerable `xlsx`.
5. Enable stricter TypeScript incrementally and reduce existing lint debt.
6. Bring separate Express server source and deployment contract under one
   reproducible repository or documented version pin.
