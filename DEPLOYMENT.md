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
1. Fetches `origin`
2. Checks out `deploy`
3. Pulls latest `deploy` with `--ff-only`
4. Builds the server tree if `/var/www/vandrouka/server/package.json` exists
5. Runs `npm install` and `npm run build` for the client
6. Restarts both `vandrouka-server` and `vandrouka-client` via PM2
7. Verifies PM2 status and HTTP health on `/` and `/dashboard/chat`

---

## Production Layout

```
/var/www/vandrouka-git/        ← git-managed (deploy branch)
  client/                      ← Next.js source + build
  server/                      ← symlink/reference only (own runtime tree)
  ecosystem.config.js          ← PM2 config
  deploy.sh                    ← deploy script

/var/www/vandrouka/            ← original production (server only now)
  server/                      ← Express server runtime tree
  backups/                     ← manual backups

/root/vandrouka-backup-*.tar.gz  ← automated backup archives
```

## PM2 Services

| Service            | Port | CWD                              |
|--------------------|------|----------------------------------|
| vandrouka-client   | 3000 | /var/www/vandrouka-git/client    |
| vandrouka-server   | 4000 | /var/www/vandrouka/server        |
| OpenTripPlanner    | 8080 | private localhost service         |

Client production environment must contain:

```env
OTP_URL=http://127.0.0.1:8080
```

Do not expose OTP directly to browsers. Next.js `/api/routing/transit` is the
validated same-origin gateway and `/api/routing/transit` GET is its health check.

---

## Secrets

- `.env` files are **never committed** — only `.env.example`
- Production `.env` files live on the VPS only
- OTP binary files (`*.pbf`, `*.obj`, `*.jar`) are excluded from git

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
