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

- Profile uses left section nav plus hero cover/avatar.
- Cards follow profile sketches: soft surface, plum accent, large rounded sections.
- Billing includes empty invoice state from supplied mock.

Mobile:

- Main session has fixed top bar and bottom tab bar.
- Trips cards become full-width, large-image cards.
- News becomes hero + compact article list.
- Friends list becomes large touch cards; remove button compact icon.
- Add friend modal becomes bottom sheet.
- Profile gets mobile top bar and bottom section nav.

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
