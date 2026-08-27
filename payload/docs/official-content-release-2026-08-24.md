# Official catalog + events release (2026-08-24)

This release closes the BELTRIP CMS/catalog/calendar content batch. It is intentionally fail-closed: a place is not considered release-ready until the canonical catalog row is published, Alesya-enabled, geographically valid, and has a stored rights-approved WebP at least 1200×675.

## Included

- Belarus.by curated catalog registry with UNESCO World Heritage, all six current Belarus Tentative List property groups, and geographically visitable Intangible Heritage anchors. World Heritage is represented by Mir, Nesvizh, Białowieża/Belovezhskaya Pushcha and the five Belarus Struve Arc stations; the Tentative layer also includes the wooden Polesye architecture property through the real St. Nikita Church anchor in Zditovo.
- Four national parks, protected reserves, major wetlands/zakaznik, Ramsar/biosphere tags, religious, ethno, military-history, gastronomy, active, agritourism, educational, event, business and industrial tourism taxonomy. Hunting tourism remains a knowledge/filter direction unless a concrete legally visitable hunting facility is verified; protected reserves are not mislabeled as hunting POIs.
- UNESCO Intangible coverage follows the current UNESCO Belarus list: four geographically visitable anchors are cards (Kalyady Tsars, Budslav Fest, Juraŭski Karahod and Negliubka); tree beekeeping, straw weaving and Vytsinanka stay in Alesya knowledge without fabricated POI coordinates. Negliubka is correctly marked as a 2025 element on the Urgent Safeguarding List.
- Exact requested Alexandria festival location near the Kopys–Alexandria bridge (`belarus-by-registry:alexandria-kupalle`), tagged for ethno/event/agritourism. A real BELEXPO venue card covers the business-tourism direction; BELAZ and MTZ cover industrial tourism.
- Industrial-tourism anchors for BELAZ and MTZ.
- Alesya theme detection and RAG knowledge for the official tourism directions. Provenance URLs remain internal; Alesya/public catalog receive the canonical card data. The release now validates the RAG index after indexing and refuses READY if any published official Alesya-enabled card is missing its canonical `loc:<catalog-id>` knowledge chunk.
- Strict Wikimedia auto-photo approval plus manual CMS candidate review fallback. Automatic approval requires verified rights, allowed license, strong title match and source size >= 1400×700. The storage pipeline keeps up to 1600 px width at WebP quality 86; final stored-photo release gate is >= 1200×675 WebP.
- The supplied 05.05.2024 event document parsed into exactly 179 immutable source records. Dates are never shifted to 2026. Records are imported to Payload as `archived`/`historical`; new/current events remain editable and publishable in CMS.
- Calendar uses real year/month/day arithmetic, selected-day ranges and nearest confirmed events. The 2024 source archive is selectable as 2024 and is never presented as current-year data.
- Event CMS contains date range, raw source date, place, coordinates when matched to a verified catalog place, organizer/contact data, link, photo provenance, source row/year and verification state.
- Deploy now runs server SQL migrations, Payload migrations, site-content sync and idempotent event-document sync. Public smoke covers World Heritage, the Zditovo Tentative anchor, Intangible Heritage, national parks, a nature reserve, eco-tourism and Alexandria, including stored WebP/coordinates.
- Legacy Payload collections (`Participants`, `Championships`, `JuryMembers`, `Opportunities`, `FaqItems`) and the unused Payload 2FA `Security` component are physically removed from the release tree; compatibility API endpoints may still return `410 Gone` but are not CMS features.

## Before push

```bash
./scripts/pre-push-release-check.sh
npm run qa:official-content
bash -n deploy.sh
bash -n scripts/release-official-content.sh
```

A full dependency-backed build/type-check must also pass in CI or on the VPS because the review container does not contain this repository's installed `node_modules`.

## Production sequence

1. Create and verify a PostgreSQL backup.
2. Push the reviewed commit to `deploy`.
3. Run deployment. To release official content in the same authorized run:

```bash
cd /var/www/vandrouka-git
RUN_OFFICIAL_CONTENT_RELEASE=1 \
CONFIRM_DB_BACKUP=1 \
PUBLIC_URL=https://beltripplanner.com \
./deploy.sh
```

If app deployment was already completed, run only the content phase:

```bash
cd /var/www/vandrouka-git
CONFIRM_DB_BACKUP=1 \
PUBLIC_URL=https://beltripplanner.com \
./scripts/release-official-content.sh
```

The command will stop with exit code 3 rather than claim success if any Belarus.by registry entry still needs review, lacks a clear rights-approved high-resolution photo, is not published, or if the catalog/Alexandria/UNESCO/RAG coverage gates fail.

## If photo auto-approval stops

This is a deliberate rights/identity guard, not a reason to weaken matching. In `/admin/data` → `Каталог мест`, open the unresolved place, use `Найти фото`, approve a clearly matching rights-verified candidate, then rerun:

```bash
cd /var/www/vandrouka/server
npm run catalog:publish:belarus-by -- --apply
npm run catalog:release:validate
npm run catalog:validate
npm run rag:index
```

Do not publish a random image merely to make the gate green.

## Event source invariant

Canonical source snapshot:

- `data/events-2024-05-05.json`
- count: 179
- source year: 2024
- locked source SHA-256: `e3ecef7f3e09c9ffaf72d5fde5a535e5be4aa60bf87898ecd1ea1568c55c6ff0`

Regenerate only from the original DOCX with `tools/generate_events_from_docx.py`. A hash mismatch is fatal.

## Historical migration note

The uploaded project snapshot contains the new `052_catalog_v2_taxonomy_sources_photos.sql` but not the historical server migration files 001–051. The existing production database is protected by the release preflight and can receive 052 when its baseline schema is already present. A brand-new database must restore the real historical migration set from the canonical Git history/backup; this release deliberately does not invent replacement 001–051 migrations.
