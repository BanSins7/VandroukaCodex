# BELTRIP push-ready release — 2026-08-24

Status of this tree: application/content code is prepared for Git review and production deployment.

Static release QA: `npm run qa:official-content` or `./scripts/pre-push-release-check.sh`.
Production content gate: `server` → `npm run catalog:release:belarus-by`.
Combined authorized deploy: `RUN_OFFICIAL_CONTENT_RELEASE=1 CONFIRM_DB_BACKUP=1 ./deploy.sh`.

Important: the strict live content phase needs the production PostgreSQL database and outbound access to official sources/Wikimedia. The stored-photo pipeline now keeps up to 1600 px width at WebP quality 86; the release gate still requires at least 1200×675. It is designed to fail closed if a card/photo cannot be verified. See `docs/official-content-release-2026-08-24.md`.


Final hardening pass:
- Current UNESCO Belarus Tentative List coverage is complete at the property-group level; Zditovo St. Nikita Church adds the previously missing wooden Polesye architecture anchor.
- Current UNESCO Intangible list is reflected correctly, including Negliubka on the 2025 Urgent Safeguarding List.
- Official-source metadata now carries a stable per-entry `registryKey`, including existing matched catalog rows, so production gates do not depend on whether a card was newly created or enriched in place.
- Release now validates Alesya RAG after indexing and performs broader public smoke checks for Tentative/Intangible/national-park/nature-reserve content.
- Unused legacy Payload collection source files and the obsolete Payload 2FA component were removed.
- Final Admin UX pass groups Events, Pages, Page Blocks, Blog, Media, Menu/Links, Site Texts and Site Settings into task-oriented sections; native booleans render as switches and document actions are aligned. The operational Catalog editor now shows curated columns, structured location/taxonomy/source/photo sections, the current photo/rights state and a single publication status that derives public visibility. Manual publication is blocked until a rights-approved photo exists.

- Production landing builds now read `FRONTEND_URL` from `/var/www/vandrouka/server/.env.production` first and default to `https://beltripplanner.com`; the obsolete `vandrouka.by` fallback is removed.
