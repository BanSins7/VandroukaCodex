# Vandrouka Personal Session + Profile Handoff

## Branch Scope

Branch: `feature/major-update-personal-session`

This branch owns the personal session area:

- Trips/dashboard entry.
- News/inspiration.
- Friends/social list and add/remove modal.
- Alesya floating chat overlay.
- Profile center and account settings.
- Mobile adaptation for trips/news/friends/profile entry.

## Routes Added

Personal session routes:

- `/dashboard`
- `/dashboard/trips`
- `/dashboard/news`
- `/dashboard/news/[articleId]`
- `/dashboard/friends`

Profile routes:

- `/dashboard/profile`
- `/dashboard/profile/edit`
- `/dashboard/profile/preferences`
- `/dashboard/profile/security`
- `/dashboard/profile/billing`
- `/dashboard/profile/notifications`
- `/dashboard/profile/privacy`
- `/dashboard/profile/support`
- `/dashboard/profile/danger`

`DashboardShell` intentionally bypasses old `AppShellNext` for these routes so the new redesign does not get wrapped by the legacy sidebar/footer.

Locale-prefixed paths such as `/ru/dashboard/trips` are normalized through `stripLocaleFromPath` before this check. If legacy footer/mobile nav appears around these pages, inspect `client/src/components/DashboardShell.tsx` first.

## Core Files

- `client/src/screens/PersonalSessionPage.tsx`
- `client/src/screens/PersonalSessionPage.module.scss`
- `client/src/screens/ProfileScreen.tsx`
- `client/src/screens/ProfileScreen.module.scss`
- `client/src/store/profileStore.ts`
- `client/src/store/friendsStore.ts`
- `client/src/app/(app)/dashboard/**/page.tsx`
- `client/src/components/DashboardShell.tsx`

## Profile Data Model

Profile state lives in persisted Zustand store:

`client/src/store/profileStore.ts`

Persist key:

`vandrouka-profile-v1`

Stored data:

- `profile`: name, email, avatar, cover, bio, home city, language, timezone.
- `preferences`: food, activity level, pace, budget style, transport, accessibility, packing notes.
- `security`: email verification, Google connected flag, active sessions.
- `billing`: tier, payment method, invoices.
- `notifications`: email, push, trip reminders, friend invites, Alesya suggestions.
- `privacy`: profile visibility, shared trips visibility, friend discovery, analytics.
- `supportTickets`: local support/feedback/bug report records.
- `deletedAt`: local deletion marker.

## Working Profile Features

- Avatar upload: reads image file into data URL and persists.
- Cover upload: reads image file into data URL and persists.
- Edit profile form: validates name/email and persists.
- Travel preferences: all fields persist.
- Security: email verify toggle, Google connect toggle, revoke non-current sessions, logout current session.
- Billing: plan switch updates profile store and subscription store, payment method label persists, invoice empty state.
- Notifications: all toggles persist immediately.
- Privacy: visibility settings persist, export downloads JSON.
- Support: ticket creation persists locally.
- Danger zone: export before delete, logout, reset demo data, local delete flow gated by typing `DELETE`.

## Friends + Invite Link Logic

Friends state lives in persisted Zustand store:

`client/src/store/friendsStore.ts`

Persist key:

`vandrouka-friends-v1`

Working behavior:

- Friends list persists across refresh.
- Search filters by name, email, and note.
- Add friend by email still creates a pending friend locally.
- Remove friend deletes from persisted store.
- "Copy invite link" generates a shareable URL: `/dashboard/friends?invite=<encoded payload>`.
- Invite payload contains token, inviter name/email/avatar, and created timestamp.
- Recipient can open the link from any external platform; the friends screen accepts `?invite=...`, adds inviter as a friend, shows a status banner, and removes the query from the URL.
- Duplicate protection checks invite token and inviter email.
- Last 10 outgoing invite links are kept locally for merge/debug purposes.

Backend merge target:

- Replace encoded client-only payload with server-issued invite token.
- Suggested endpoints:
  - `POST /api/friends/invites` -> `{ url, token }`
  - `POST /api/friends/invites/:token/accept`
  - `GET /api/friends`
  - `POST /api/friends`
  - `DELETE /api/friends/:id`
- Keep current query contract (`/dashboard/friends?invite=token`) so external links do not change.

## Latest UX Fixes

- Vandrouka brand on personal dashboard and profile top bars routes back to `/dashboard/trips`.
- Profile desktop no longer uses duplicated fixed sidebar; one content nav remains inside the profile canvas.
- Profile pages have a desktop "Back to dashboard" escape button.
- Profile select controls use custom styling instead of native gray gradients/arrows.
- FAQ rows expand with real answers.
- Personal dashboard location pill no longer hardcodes Saint Petersburg. It asks browser geolocation permission, reverse-geocodes with BigDataCloud client endpoint, then stores label in `localStorage` key `vandrouka.location.label`.
- Alesya overlay is taller on desktop/mobile.
- Profile drop-up closes on outside click.

## Backend Merge Notes

Current backend server source is absent on this branch. For now, profile logic is production-safe local persistence through Zustand. During grand merge, replace store mutators with API calls while preserving same state shape and UI contracts.

Suggested backend endpoints:

- `GET /api/profile`
- `PATCH /api/profile`
- `PATCH /api/profile/preferences`
- `PATCH /api/profile/security`
- `PATCH /api/profile/billing`
- `PATCH /api/profile/notifications`
- `PATCH /api/profile/privacy`
- `POST /api/profile/support`
- `POST /api/profile/export`
- `DELETE /api/profile`
- `DELETE /api/profile/sessions/:id`
- `POST /api/uploads/avatar`
- `POST /api/uploads/cover`

Keep optimistic UI: update local store after successful API response, fallback to cached local data when backend unavailable.

## UI Notes

Desktop:

- Profile uses an in-content section nav plus hero cover/avatar. Do not restore the old fixed profile sidebar; it caused duplicated/offset layout on desktop.
- Cards follow profile sketches: soft surface, plum accent, large rounded sections.
- Billing includes empty invoice state from supplied mock.

Mobile:

- Main session has fixed top bar and bottom tab bar.
- Trips cards become full-width, large-image cards.
- News becomes hero + compact article list.
- Friends list becomes large touch cards; remove button compact icon.
- Add friend modal becomes bottom sheet.
- Profile gets mobile top bar and bottom section nav.

## High-Risk Merge Areas

These need deliberate review during grand merge:

- `DashboardShell` wrapper logic: this branch bypasses `AppShellNext` for `/dashboard`, `/dashboard/trips`, `/dashboard/news`, `/dashboard/friends`, `/dashboard/profile`, and nested profile/news paths. If another branch edits shell/auth/layout, preserve the bypass or the redesign will be wrapped by the legacy sidebar/footer/mobile nav.
- Locale rewrites: middleware rewrites `/ru/dashboard/...` to `/dashboard/...`; `DashboardShell` strips locale before route matching. Test both raw and locale-prefixed URLs after merge.
- `/dashboard` ownership: this branch makes `/dashboard` personal-session entry, not legacy dashboard/chat. If another branch expects `/dashboard/chat` or `/dashboard/map` as default, choose one redirect policy explicitly.
- Friend state: this branch adds `friendsStore` local persistence. If another branch adds backend friends API, replace local-only operations with API calls but keep UI status states and query accept flow.
- Profile state: this branch adds `profileStore` local persistence. If backend profile schema differs, write adapter functions instead of changing UI components directly.
- Invite links: current payload is client-encoded, not secure. Merge should use server-issued opaque token before production. Keep external URL shape `/dashboard/friends?invite=<token>`.
- Auth/login: this branch includes simple email-link API routes and login UI. If another branch has real auth/server email, prefer real backend implementation and map current UI to it.
- Google OAuth: UI exists, but real OAuth still depends on valid Google client env vars and backend callback. Invalid client shows Google 401.
- Alesya: current overlay UI is local/demo response. If AI/RAG branch adds API, wire panel submit to that endpoint and keep overlay animation/positioning.
- Location pill: browser geolocation requires user permission and uses BigDataCloud reverse geocode. If privacy policy/backend wants no third-party client call, replace with backend geocode proxy or make location manual.
- Subscription/billing: profile billing updates `profileStore` and `subscriptionStore`; if billing branch has Stripe/real invoices, map current billing view to server data.
- CSS Modules: big UI is in `PersonalSessionPage.module.scss` and `ProfileScreen.module.scss`. Merge conflicts here can silently break mobile. After conflict resolution, test 390px mobile and desktop.
- New route files: this branch adds many `client/src/app/(app)/dashboard/.../page.tsx` files. If another branch adds same paths, compare rendered component ownership before choosing.
- `package.json`/lockfile: branch includes dependency changes from earlier auth/email work. During merge, do not blindly delete lockfile changes; run install/build after resolving.

## Branch Ownership Boundary

This branch should own:

- Personal-session landing dashboard redesign.
- Trips list shell only, not full trip internals.
- News list/detail pages.
- Friends list/add/remove/invite UI.
- Profile overview/settings pages.
- Simple login UI bridge.
- Alesya floating overlay UI.

This branch should not own:

- Full trip creation pipeline internals.
- Trip detail/planner branch pages.
- Backend database schema final source of truth.
- Production payment provider integration.
- Production OAuth provider setup.
- Final RAG/AI knowledge base.

When conflicts appear, prefer other branches for their owned areas and keep this branch for navigation/profile/friends shell.

## Data Contracts To Preserve

Profile UI expects:

```ts
ProfileData = {
  name: string;
  email: string;
  avatar: string;
  cover: string;
  bio: string;
  homeCity: string;
  language: string;
  timezone: string;
}
```

Travel preferences UI expects:

```ts
TravelPreferences = {
  food: string;
  activityLevel: "Low" | "Medium" | "High";
  pace: "Relaxed" | "Balanced" | "Packed";
  budgetStyle: "Saver" | "Balanced" | "Premium";
  transport: string[];
  accessibility: string;
  packingNotes: string;
}
```

Friends UI expects:

```ts
FriendModel = {
  id: string;
  name: string;
  email: string;
  note: string;
  shared: number;
  avatar: string;
  online?: boolean;
  away?: boolean;
  inviteToken?: string;
}
```

Invite accept flow expects:

```ts
GET /dashboard/friends?invite=<token>
```

Current local token is encoded JSON. Production token should be opaque, server-stored, and expire.

## Suggested Merge Order

1. Merge backend/server branch first into integration branch.
2. Merge trip pipeline branch second, resolving `/dashboard/trip/new` and trip detail routes.
3. Merge trip detail branch third.
4. Merge this personal-session branch after route ownership is clear.
5. Wire `profileStore` and `friendsStore` actions to backend API.
6. Replace Alesya demo response with AI/RAG endpoint.
7. Run desktop/mobile smoke before any deployment.

Reason: this branch is mostly UI shell and needs final backend/trip routes to wire buttons correctly.

## Conflict Resolution Notes

- If `DashboardShell.tsx` conflicts, keep auth hydration/guest session behavior from the strongest backend branch, but keep personal dashboard bypass for paths listed above.
- If `AuthScreenClient.tsx` conflicts, preserve whichever branch has real auth behavior; current `SimpleLoginScreen` can remain as visual shell.
- If `GroupChat.tsx` or `GroupManagement.tsx` conflicts, prefer chat branch logic; this branch only made compatibility/UI fixes from earlier bug work.
- If `VerifyEmailClient.tsx` conflicts, prefer backend-auth branch verification logic, but keep user-facing route stability.
- If `subscriptionStore`/billing conflicts, prefer payment branch source of truth and adapt `ProfileScreen` billing section.
- If `tripsStore` conflicts, prefer trip branches. `PersonalSessionPage` only reads trips for cards and can adapt to renamed fields.
- If global styles conflict, avoid reintroducing outer black dotted frame/reference mock background. It was not intended as website UI.
- If old `AppShellNext` appears on redesigned personal pages, inspect `DashboardShell` first, not CSS.

## Production Readiness Gaps Before Final Release

- Friend invite links need backend-issued token and expiry.
- Email friend invite currently adds local pending friend; no real email send.
- Profile uploads store data URLs locally; production needs upload endpoint/CDN or object storage.
- Support tickets persist locally; production needs backend ticket table/API.
- Account deletion/logout-all-devices are local placeholders; production needs server token revocation and account deletion.
- Billing/invoices are UI-ready, not payment-provider-backed.
- Google connect button is state/UI only unless OAuth env/provider exists.
- Alesya chat overlay is UI-ready but not connected to RAG/AI endpoint.
- Location geocoding is client-side external call; privacy/security may require backend proxy.
- News content is demo/static.
- Some eslint warnings remain in older repo files. Build passes, but cleanup may be separate tech-debt task.

## Manual Merge Smoke Checklist

Desktop:

- `/dashboard/trips`: no legacy shell/footer, cards visible, dropdown pushes content, New Trip routes.
- `/dashboard/news`: article cards open detail route, back button works.
- `/dashboard/friends`: search filters, add by email persists, remove persists, invite link copies.
- `/dashboard/friends?invite=<token>`: accepts invite once, shows status, cleans URL.
- `/dashboard/profile`: hero/profile visible, no duplicated fixed sidebar, brand/back route to trips.
- `/dashboard/profile/preferences`: selects look custom, no native gray gradient.
- `/dashboard/profile/notifications`: toggles persist after refresh.
- `/dashboard/profile/privacy`: visibility settings persist, export downloads JSON.
- `/dashboard/profile/support`: FAQ expands with answers, ticket creation persists.
- `/dashboard/profile/danger`: DELETE guard works.

Mobile around 390px width:

- Trips: no horizontal scroll, top controls visible, bottom nav visible.
- Friends: add friend modal becomes bottom sheet, invite copy area visible.
- News: hero and latest list match supplied mobile sketch.
- Profile: mobile top and bottom section nav visible, content not hidden under nav.
- Alesya: popup taller than previous broken white panel, can close/open without covering bottom nav permanently.

Locale:

- Repeat smoke on `/ru/dashboard/trips`, `/ru/dashboard/friends`, `/ru/dashboard/profile`.
- No old `Мобильная навигация` or `© 2026 Vandrouka` footer should appear inside personal redesign pages.

Auth:

- Logged-out guest session reaches personal pages.
- Real logged-in session does not lose profile/friend data after auth hydration.
- `/auth` redirects/flows still work after root `/` redirect to login.

Build:

```bash
cd client
npx tsc --noEmit
npm run build
```

Expected build caveat:

- Existing lint warnings in legacy files are known.
- Build should exit `0`.

## Known Intentional Deferrals

Not implemented as standalone advanced pages:

- Connected apps page.
- Deep/advanced trip preference taxonomy.
- Real OAuth connect/disconnect.
- Real payment processor/invoice downloads.
- Real backend account deletion.

Reason: those depend on other branches/backend contracts.

## Verification

Run from `client/`:

```bash
npm run build
```

Expected:

- Build passes.
- Existing repo lint warnings may remain in older files.
- New routes appear in Next route table.

If network is blocked, `npm run build` can fail on `next/font` with `getaddrinfo ENOTFOUND fonts.googleapis.com`; this is environment/network, not profile code. Use `npx tsc --noEmit` for local type verification in that sandbox.

Manual smoke:

- Visit `/dashboard/trips`, `/dashboard/news`, `/dashboard/friends`.
- Visit `/ru/dashboard/trips`, `/ru/dashboard/friends`, `/ru/dashboard/profile`; legacy shell/footer should not wrap new pages.
- Visit all `/dashboard/profile/*` routes.
- Edit profile and refresh; values persist.
- Toggle notifications/privacy and refresh; values persist.
- Add support ticket and refresh; ticket persists.
- Change plan in billing; plan persists and subscription tier updates.
- Export data from privacy/danger; JSON downloads.
- In Friends, click Add Friend -> Copy invite link -> open copied URL in a fresh tab/browser profile; friend is added once and status appears.
