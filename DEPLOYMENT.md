# Vandrouka — Deployment Guide

## Branch Strategy

| Branch   | Purpose                              | Where used       |
|----------|--------------------------------------|------------------|
| `main`   | Development — all completed changes  | Local + GitHub   |
| `deploy` | Production — stable, tested code     | VPS pulls this   |

**Never work directly on `deploy`.** Always commit to `main` first.

---

## Local Development Workflow

```bash
git checkout main
git pull origin main

# ... make changes ...

# Run checks before committing
cd client
npm run type-check
npm run check:i18n
npm run build
cd ..

# Commit
git add <specific files>
git commit -m "feat|fix|chore: clear description"
git push origin main
```

---

## Deploying to Production

Only after local checks pass:

```bash
# 1. Merge main into deploy (fast-forward preferred)
git checkout deploy
git merge --ff-only main
git push origin deploy
git checkout main

# 2. SSH into production and run deploy script
ssh -i ~/.ssh/vandrouka_deploy root@87.232.65.200
cd /var/www/vandrouka-git
./deploy.sh
```

The deploy script (`/var/www/vandrouka-git/deploy.sh`) automatically:
1. Pulls latest `deploy` branch
2. Runs `npm install` (client)
3. **Stops `vandrouka-client` before build** (prevents stale CSS hashes in memory)
4. Runs `npm run build` (client)
5. Starts `vandrouka-client` via PM2 and verifies CSS assets match the build
6. Verifies PM2 status and HTTP health

---

## Production Layout

```
/var/www/vandrouka-git/        ← git-managed (deploy branch)
  client/                      ← Next.js source + build
  server/                      ← symlink/reference only (own repo)
  ecosystem.config.js          ← PM2 config
  deploy.sh                    ← deploy script

/var/www/vandrouka/            ← original production (server only now)
  server/                      ← Express server (own git repo)
  backups/                     ← manual backups

/root/vandrouka-backup-*.tar.gz  ← automated backup archives
```

## PM2 Services

| Service            | Port | CWD                              |
|--------------------|------|----------------------------------|
| vandrouka-client   | 3000 | /var/www/vandrouka-git/client    |
| vandrouka-server   | 4000 | /var/www/vandrouka/server        |

---

## Secrets

- `.env` files are **never committed** — only `.env.example`
- Production `.env` files live on the VPS only
- Public transport schedules use server-side Yandex Rasp via `YANDEX_RASP_API_KEY`

---

## What NOT to do

- Do not `git add .env` or any secret file
- Do not commit `node_modules/`, `.next/`, `dist/`, `*.tsbuildinfo`
- Do not push directly to `deploy` from local
- Do not force-push `deploy` without explicit reason and confirmation
- Do not run `npm run build` on VPS without first pulling `deploy`
- Do not skip `npm run type-check` and `npm run check:i18n` before merging to deploy

---

## GitHub Repository

`https://github.com/ChunChunMaruOfficial/vandrouka`

VPS deploy key: `/root/.ssh/vandrouka_github` (read-only, registered on GitHub)
