# Localization

## Editorial content

Reader-facing CMS `pages` and `page-blocks` are published only on their exact locale (`ru`, `be`, `en`, `zh`). Do not fall back to a Russian CMS body on non-Russian routes. Built-in legal/about/pricing content continues to use the per-language i18n dictionaries when no matching published CMS page exists; additional dynamic CMS-only pages return 404 until a reviewed translation is published.

CMS site-text/link/media-ALT and SEO overrides must be language-specific: missing non-Russian values fall back to bundled i18n/SEO copy or remain absent, never silently leak `value_ru`, `label_ru`, or `seo_title_ru`. Legal entity names, contact values and explicit photo attributions are factual fields, not automatically translated.

Approved `cms.blog_posts` use `source_locale` plus optional JSON `translations` keyed by target locale. Translated versions require complete title/excerpt/content and `sourceDigest` matching SHA-256 of the current original `[title, excerpt, content, tags, author_role]`. A changed original invalidates stale published translations immediately; articles without reviewed translations are not shown on other language feeds. The app never machine-translates user-submitted text. Additive migration `20261011_080000_blog_localization` must be applied in the standard release process. No changes to moderation, user content, or existing post IDs. Do not publish draft translation fields or change this fail-closed behavior without an explicit product decision.

## E-mails and invitations

For email verification/login, password reset, trip invitations and friend requests, use `server/src/lib/publicMessageCopy.ts`. Resolve recipient locale from `profile_json.language` if present; otherwise use the selected interface locale in the request's `Accept-Language` header. Do not translate user-generated trip names, personal messages, or alter invite token handling. Escape names/URLs in outbound HTML. The assistant fallback follows the language of the current message or selected interface. Readonly and group-invite links stay distinct; locale changes only their URL prefix, not tokens or permissions. PDF export has unresolved simplified-Chinese font coverage (Roboto VFS); do not claim it is fully localized until verified.
## Reminders and PDF

System trip reminders in `GET /notifications` are re-rendered on each read from authoritative calendar and trip data in the caller's `Accept-Language` locale (RU/BE/EN/ZH). Other stored notifications retain authored text; when the original reminder's source row is gone, fall back to the stored snapshot. NotificationCenter re-fetches on language switch. Reminder emails link to the saved recipient locale.

Chinese pdfmake exports require an authorized local TrueType file at `client/public/fonts/beltrip-cjk-regular.ttf`; the binary is not shipped with source patches. PDF rendering must fail with localized actionable text instead of silently emitting unsupported glyphs when it is absent. Do not download fonts from arbitrary third-party CDNs in the client. Maintain all three PDF export templates.

## API errors, Alesya and notifications

- User-facing API errors with an exact known system string are localized via `server/src/lib/publicApiLocalization.ts` on ordinary-user `/api/...` endpoints. Keep `code`, status and other fields unchanged. Never translate arbitrary server exceptions or user-written text.
- Alesya `/api/ai/route` returns four-language route summary and known localized place names from RAG `names` fields; do not fabricate localized descriptions not present in source data. Chat refuses out-of-scope questions on the user's selected language and includes locale in its system prompt.
- Friend-request, accepted-request and trip-invite notifications are relocalized at read-time from structured invitation records, without overwriting stored text or attempting to translate user chat messages.
- Chinese PDF remains dependent on an approved TrueType font in `client/public/fonts/beltrip-cjk-regular.ttf`. The optional user-controlled installation helper is `tools/install-beltrip-cjk-font.ps1`. No font binaries are distributed in the patch.
