# BELTRIP push/deploy ready

Main operator guide: `docs/git-push-deploy-2026-08-24.md`.

Pre-push gate:

```bash
./scripts/pre-push-release-check.sh
```

Production deploy after a verified database backup:

```bash
RUN_OFFICIAL_CONTENT_RELEASE=1 \
CONFIRM_DB_BACKUP=1 \
PUBLIC_URL=https://beltripplanner.com \
./deploy.sh
```

The content phase is fail-closed: official catalog drafts are not exposed until coordinates, taxonomy, source metadata and rights-approved high-resolution photos pass the release gates. The supplied 05.05.2024 document remains a 179-event 2024 archive and is never date-shifted into 2026.


Admin operator smoke before production:

```text
/admin                     dashboard + role-aware navigation
/admin/collections/events  grouped event/date/contact/photo/source blocks
/admin/collections/pages   content + SEO blocks
/admin/collections/page-blocks  grouped block editor, switch-style external-link control
/admin/resources?resource=catalog  curated table, sectioned editor, photo review, one publication status
```

`./scripts/pre-push-release-check.sh` includes the static Admin CMS UX gate in addition to official-content/event checks.
