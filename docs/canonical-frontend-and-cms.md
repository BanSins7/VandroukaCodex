# Canonical frontend and CMS contract

## Public frontend

`client/` (Next.js) is the only runtime public BELTRIP frontend. The historical Vite application under `server/landing/` is retired: it is no longer mounted, synchronized, built or served.

A Windows copy-with-replace cannot physically delete old tracked files, so the historical folder may remain in a replacement-only installation until a later repository cleanup. Its package is marked retired and production deploy removes the old runtime copy. It is not a second runtime frontend.

## Editable content source

Payload/PostgreSQL CMS is the single editable source of truth for public site content. Public Next.js pages/API read from that canonical CMS path.

Bundled locale/content files may remain only as read-only fallbacks or historical import inputs. They are not separately editable CMS sources and must not become a second publishing workflow.

## Rules

- Do not mount `server/src/landing.ts` from the Express application.
- Do not mount the legacy `server/src/routes/publicCms.ts` facade.
- Do not build or sync `server/landing` in `deploy.sh`.
- Do not make browser JavaScript read/write the refresh token; refresh is HttpOnly-cookie-only.
- Production deploy must depend on the GitHub `verify` job.
- Fallback content must remain read-only and must not compete with Payload as an editable source.
