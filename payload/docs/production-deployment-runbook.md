# Production deployment runbook

Read only for an explicitly authorized production deployment. Production branch: `deploy`; VPS: `87.232.65.200`.

## Topology

- Git checkout: `/var/www/vandrouka-git`
- Client runtime/build: `/var/www/vandrouka-git/client`
- Server runtime: `/var/www/vandrouka/server`
- Active server env: `/var/www/vandrouka/server/.env.production`; verify PM2 environment.
- PM2: `vandrouka-client`, `vandrouka-server`

`deploy.sh` syncs server source/migrations/package files into the runtime directory, preserves env, runs explicit Payload migrations and the idempotent legacy-blog copy, builds landing/server/client, recreates the server PM2 process from runtime `dist/index.js`, checks CSS, and prints logs. The landing build reads `FRONTEND_URL` from `/var/www/vandrouka/server/.env.production` first (legacy `.env` is fallback only) and defaults to `https://beltripplanner.com`. Payload production uses migrations with `push: false`. Never build only the git-tree server while leaving `/var/www/vandrouka/server/dist` stale.

## Before deploy

- Confirm a clean reviewed commit and latest `origin/deploy`.
- Back up PostgreSQL, uploads, active env, and risky files.
- Never commit or overwrite production env.
- Run affected type, build, migration, and release checks.

## After deploy

```bash
pm2 list
pm2 logs vandrouka-client --lines 100 --nostream
pm2 logs vandrouka-server --lines 100 --nostream
nginx -t
curl -I https://beltripplanner.com/
curl -I https://beltripplanner.com/en/auth
curl -fsS https://beltripplanner.com/api/health
sleep 60
pm2 list
```

Confirm no crash loop, correct commit and runtime paths, applied migrations, provider readiness, canonical auth callback host, and public routes.

## Official Belarus.by catalog + 05.05.2024 events release

The 2026-08-24 content batch is released with a strict post-build gate. After a verified PostgreSQL backup, either run deploy with:

```bash
RUN_OFFICIAL_CONTENT_RELEASE=1 CONFIRM_DB_BACKUP=1 PUBLIC_URL=https://beltripplanner.com ./deploy.sh
```

or, after a normal deploy:

```bash
CONFIRM_DB_BACKUP=1 PUBLIC_URL=https://beltripplanner.com ./scripts/release-official-content.sh
```

This phase imports/enriches the curated Belarus.by registry, resolves only confident rights-approved Wikimedia photos, refuses partial draft publication, validates UNESCO/protected-area/theme coverage including Alexandria and the Zditovo wooden-Polesye Tentative anchor, rebuilds Alesya RAG, verifies every published official Alesya-enabled card has a canonical RAG chunk, syncs all 179 source-document events into Payload, and performs public smoke checks for UNESCO World Heritage/Tentative/Intangible, national parks, a nature reserve and Alexandria. Exit code `3` means content is intentionally held for review and must not be described as production-complete.
