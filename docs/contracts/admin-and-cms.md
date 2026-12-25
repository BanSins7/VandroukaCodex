# Admin panel and CMS

## Payload admin and CMS

The dashboard period range comes from read-only `/api/admin/overview.period` and must match the SQL filter. Custom `/admin/data` views use native Payload Nav/Header when present, otherwise a single collapsible fallback; never duplicate native chrome or add a second tab-specific top bar. Editing/JSON drawers and one dismissible error toast are portaled to `document.body`, with repeat errors refreshing the timeout. Bookings and notifications remain functional backend resources but are hidden in CMS navigation and custom data browser by product decision.
CMS Messages now use an admin-only, read-only grouped endpoint `/api/admin/resources/grouped/messages` (30 trips per page; 50 messages loaded on expansion) under the existing moderation role policy. Search and child paging operate on actual message rows, hide/restore still uses the audited transactional PATCH `/api/admin/moderation/messages/:id`, and CSV export remains the existing flat resource endpoint. Do not disclose private group chats to public reads, prefetch all messages, or change payment endpoints.
Payload at `/admin` is the only supported administrator UI. PostgreSQL `public` tables remain the source of truth for users, trips, routes, budgets, calendars, tasks, bookings, messages, memberships, invites, friends, escort requests, news, catalog, billing, and RAG status. Admin APIs use explicit resource/field allowlists; never restore mirror collections or `admin:sync`. Failed catalog reindexing is retried only through authenticated `POST /api/admin/content/catalog/:id/rag`; it records an audit entry and must keep reporting `pending` until Express confirms success.

Payload owns administrator accounts and site content in schema `cms`: `site_settings`, `site_links`, `site_texts`, `site_media`, `pages`, `page_blocks`, `events`, `blog_posts`, plus Payload internal tables. The retired `participants`, `championships`, `opportunities`, `jury_members`, and `faq_items` tables may remain in PostgreSQL only for rollback/history; they are not registered in Payload Admin and their old public API routes return `410`. Public FAQ/pricing FAQ content comes from page blocks or localized site-text fallbacks, not the retired FAQ collection. `site_texts` is for public/product copy only: internal BELTRIP Admin strings such as `adminDashboard.*` are deliberately excluded from synchronization, public delivery, and the editable CMS list so editors cannot break the CMS interface itself.

CMS contracts:

- Site text overrides are localized RU/BE/EN/ZH and fall back to bundled i18n when a CMS value is absent/draft. `admin:sync-site-content` is idempotent and must not overwrite editor changes unless explicitly run with its overwrite option.
- Static pages use `draft`/`published`, locale, rich text, page SEO, and optional ordered `page_blocks`. Supported page slugs include `about`, `tariffs`, `contacts`, `privacy`, `terms`, `payment-info`, `cooperation`, and `faq`. Page blocks support section/callout/image/CTA/FAQ; actions accept only internal paths, HTTPS, `mailto:`, or `tel:`.
- `site_media.slot_key` is the stable public visual binding. Published media is exposed only when rights are not `review`; permission/licensed media additionally requires the verification/source data defined by the public CMS serializers. Licensed media requiring attribution must retain/display that attribution on consuming surfaces. Current reserved slots include `auth.hero.background`, `landing.place.<id>`, and `seo.default-og`; page blocks can reference arbitrary verified slots such as `page.<slug>.*`.
- Site settings own brand/contact/legal details, default SEO, landing hero videos, and footer/developer values. Structured JSON-LD must consume these CMS values and must not invent company or pricing facts.
- Admin editing UX is intentionally operator-oriented: long Payload forms are grouped into collapsible sections, boolean content fields render as explicit on/off switches, and document action buttons stay aligned. The custom operational resource browser uses curated columns, sectioned editors, status pills, a current-photo/rights summary, and one publication status instead of exposing raw database flags. Manual Catalog publication requires a rights-approved photo; do not regress to flat field walls, naked checkboxes, duplicated navigation tabs, or separate `content_status` + `is_active` publication controls.
- Product analytics/PostHog reporting is not part of Payload Admin. Browser analytics may remain consent-first in the customer application, but `/admin` is an operational/content panel only.
- Admin sign-in is email + password. Login-time TOTP/2FA is disabled by product decision; the old TOTP database columns may remain only for rollback and must not be exposed in the current Admin UI. The custom `/admin/account` view allows a signed-in administrator to change their own name/email/password and sign out; role changes remain superadmin-only.
- `superadmin` alone manages admin accounts/roles and reads the audit log. `admin`, `content-manager`, and `moderator` have section-specific access.
- Directus is not an active application dependency. Keep its database schema/volume for rollback until a separate deletion decision.

Append-only Payload migrations `20260824_090000_cms_site_content_calendar` and `20260824_110000_cms_finish_admin_auth` establish the current CMS structures. Never use schema push to replace them.

Primary files: `client/src/admin/*`, `client/src/app/api/admin/*`, `client/src/app/api/cms/*`, `client/src/payload/*`, `client/src/lib/cmsSiteContent.ts`, `client/src/lib/useCmsPage.ts`, `client/src/lib/seo.ts`, and `docs/admin-payload-deployment.md`.

## Admin chrome, organizer transfer, audit

- Payload `RootPage` alone owns the native admin header and navigation on Dashboard and Data custom views. Do not reintroduce `AdminChromeFallback` markup or a parallel sidebar. Verify `/admin` and `/admin/data?resource=...` in browser before deployment.
- An accepted invite writes a real `trip_members` row with status `planning`; do not confuse trip-preparation status with membership. Organizer transfer checks actual membership and runs row-locked demotion/promotion/`trips.owner_id` update/audit in one transaction.
- The catalog editor hides legacy source/rights fields but preserves their database values. The inline photo preview/upload uses the existing secured `/api/admin/content/catalog/:id/photo` endpoint; no URL or licensing fields are exposed in the editor.
- `/api/admin/resources/grouped/audit` is superadmin-only and returns paginated groups by admin email; its child records contain *sanitized* JSON snapshot fields only. Never leak credential hashes, tokens or session metadata through audit UI.
- Operations navigation hides `rag-health`; the underlying RAG service and role-protected API are not removed.
- No financial/payment code or SQL migration should be touched by this change.

## Admin and trip list correctness

- Payload `RootLayout` is the sole admin chrome. Custom AdminDashboardView/AdminDataView/AdminAccountView return their page content without a nested `DefaultTemplate`, to avoid duplicate nav/header.
- `server/src/trips/mapper.ts` serializes PostgreSQL `DATE` with `tripCalendarDay` into calendar-only `YYYY-MM-DD`; never pass a pg Date directly to JSON for trip start/end, which shifts days in some server timezones.
- Admin resource trip dates are SQL `to_char(...::date,'YYYY-MM-DD')` strings. Admin date editor validates actual calendar days, and writes explicit `::date`. Avoid `new Date(YYYY-MM-DD).toISOString()` for calendar-day persistence.
- Onboarding draft reuse requires explicit `onboardingCompleted: false` and server verification before updating a trip. Finished/legacy trips are never auto-selected as new-wizard drafts. Keep autosave from overriding completion.
- My Trips cards have equal fixed height and title clamping; expose the full trip name in the title tooltip.
- Admin trip button labeled `JSON` retains JSON viewer, and member-only `ready` presentation is `Finished`; these do not change persisted statuses.
- Do not push or deploy without explicit user approval.
