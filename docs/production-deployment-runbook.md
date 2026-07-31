# Production deployment runbook

Read only for an explicitly authorized production deployment. Production branch: `deploy`; VPS: `87.232.65.200`.

## Topology

- Git checkout: `/var/www/vandrouka-git`
- Client runtime/build: `/var/www/vandrouka-git/client`
- Server runtime: `/var/www/vandrouka/server`
- Active server env: `/var/www/vandrouka/server/.env.production`; verify PM2 environment.
- PM2: `vandrouka-client`, `vandrouka-server`

`deploy.sh` syncs server source/migrations/package files into the runtime directory, preserves env, runs explicit Payload migrations and the idempotent legacy-blog copy, builds landing/server/client, recreates the server PM2 process from runtime `dist/index.js`, checks CSS, and prints logs. Payload production uses migrations with `push: false`. Never build only the git-tree server while leaving `/var/www/vandrouka/server/dist` stale.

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
