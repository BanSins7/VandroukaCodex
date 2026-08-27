# BELTRIP Payload Admin: deployment, CMS and rollback

Payload at `/admin` is the supported administrator interface. It owns only CMS/admin data in PostgreSQL schema `cms`; operational product data remains authoritative in `public` and is exposed to the admin through allowlisted read/write APIs. Directus is not an active runtime dependency and may be kept only as a rollback artifact until a separate removal decision.

## Current Admin/CMS scope

Registered Payload collections are:

- `admin-users` — administrator accounts; role changes are superadmin-only.
- `site-settings` — BELTRIP brand, contacts/legal details, hero videos and default SEO.
- `site-links` — public navigation/footer links.
- `site-texts` — RU/BE/EN/ZH interface text overrides.
- `site-media` — rights-aware media registry and reusable `slot_key` bindings.
- `pages` — localized published/draft public pages and per-page SEO.
- `page-blocks` — ordered localized page sections, callouts, images, CTAs and FAQ blocks.
- `events` — public event calendar content.
- `blog-posts` — moderated blog content.

## Editor UX contract

The Admin is designed for content operators, not as a raw database editor. Long content forms are grouped into collapsible task sections, content booleans render as switch controls, and Payload document actions stay aligned. `ResourceBrowser` uses curated per-resource columns, status pills, sectioned editors and responsive/sticky action groups. Catalog publication is controlled by one content status; saving `published` derives public visibility, while draft/pending/rejected/archived remain hidden. Manual publication is rejected until the row has a rights-approved stored photo. Catalog location, taxonomy/Alesya, source metadata, current photo-rights state and photo review are all editable without exposing public provenance URLs.

This UX is guarded by `node qa/verify-admin-cms-ux.mjs` and by `./scripts/pre-push-release-check.sh`. Avoid replacing these sections with flat forms or raw database booleans.

The old CMS collections `participants`, `championships`, `opportunities`, `jury-members` and `faq-items` are retired from the Admin and public application. Their database tables are intentionally not dropped by this rollout so rollback/history remains possible. Their compatibility API routes return HTTP `410`.

The Admin dashboard is operational only. Product analytics/PostHog reporting is not rendered or required by `/admin`. Browser PostHog, when enabled elsewhere in the application, remains subject to the existing consent/privacy contract. Admin sign-in is email + password; login-time TOTP/2FA is disabled. Old TOTP columns may remain in PostgreSQL only as rollback-compatible data and are not exposed in the current UI.

## CMS content behavior

`site-texts` overlays the bundled i18n dictionaries. Draft/missing values fall back to the bundled RU/BE/EN/ZH text. `npm run admin:sync-site-content` is idempotent: it creates missing translation/link/settings rows and keeps existing editor values unless an explicit overwrite mode is requested. Internal Admin UI keys (`adminDashboard.*`) are intentionally not content-managed: old imported rows are hidden, future syncs skip them, and public CMS endpoints do not serve them.

`page-blocks` supplement or replace a page body without code changes. Supported kinds are section, callout, image, CTA and FAQ. CTA targets are restricted to an internal `/...` path, HTTPS URL, `mailto:` or `tel:`. Public static pages currently support `about`, `tariffs`, `contacts`, `privacy`, `terms`, `payment-info`, `cooperation` and `faq`.

`site-media.slot_key` binds a published CMS media row to a visual surface. Current reserved slots include:

```text
auth.hero.background
landing.place.<place-id>
seo.default-og
page.<slug>.*
```

A `review` media item is never public. `permission` media requires a verified timestamp and source URL. `licensed` media additionally requires license and attribution; consuming UI must preserve/display that attribution. Owned BELTRIP media can be published directly.

## Required environment

Client/Next server requires `DATABASE_URL`, `PAYLOAD_SECRET`, `SERVICE_TOKEN` and `NEXT_PUBLIC_APP_URL`. Customer-facing analytics variables may still be configured for the product, but server-side PostHog query credentials are not required for Payload Admin.

Express uses the same `DATABASE_URL`/`SERVICE_TOKEN` and `PUBLIC_APP_URL`. Its `/api/cms/site-content` route mirrors settings, links, translations and approved media for the standalone landing.

Nginx must route Payload collection/auth endpoints to Next before a generic `/api/` Express catch-all:

```nginx
location ~* ^/api/(admin-users|site-media|site-settings|site-links|site-texts|blog-posts|pages|page-blocks|events|payload-preferences|payload-locked-documents)(/|$) {
    proxy_pass http://vandrouka_client;
    proxy_http_version 1.1;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-Host $host;
    proxy_set_header X-Real-IP $remote_addr;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto $scheme;
}
```

After Nginx changes run `nginx -t`, reload it, and probe a Payload auth endpoint through the public domain. An invalid admin login must return a Payload authentication response, not Express `404`.

## Migrations for this CMS generation

The append-only migrations are:

- `20260824_090000_cms_site_content_calendar` — site settings/links/texts/media plus event calendar fields and localized pages.
- `20260824_110000_cms_finish_admin_auth` — `page_blocks` and its Payload lock relation.

Apply with:

```bash
cd client
npm run payload:migrate
npm run admin:sync-site-content
```

Do not use Payload schema push in production and do not run destructive `down` migrations as a normal rollback method.

## Release verification

Before production sign-off verify: admin login with email/password; BELTRIP logo; no 2FA or product-analytics UI; role-aware quick actions; custom `/admin/account`; site settings/links/text/media edits; page body and page-block edits on all supported localized pages; event date/link behavior; media rights gating/attribution; catalog/news/admin resource permissions; audit entries; and responsive behavior on desktop/tablet/mobile.

Also verify `/register` while already signed in: it must show the current account and two explicit choices. “Continue to my account” goes to the dashboard; “Log out and register a new account” clears the previous session and reveals the normal registration flow without silently restoring the old account.

## Rollback

Restore the previous application revision and normal process configuration. Keep the new CMS tables/columns in place unless a verified database restore is explicitly required; they do not replace authoritative `public` product tables. Do not delete retired legacy CMS tables merely to clean the Admin UI. If a database restore is genuinely required, stop writers first and use the verified pre-deploy backup, then reconcile records created after that backup.
