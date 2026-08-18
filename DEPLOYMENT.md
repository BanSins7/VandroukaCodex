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

Vandrouka uses **automatic push-to-deploy**: any push to the `deploy` branch triggers a GitHub Actions workflow that calls a webhook on the production server; the server runs `deploy.sh` itself. No manual SSH required after the one-time setup below.

### How the auto-deploy works

```
push to `deploy`
   │
   ▼
GitHub Actions: .github/workflows/deploy.yml
   │   POST https://<VANDROUKA_DEPLOY_URL>/api/deploy
   │   Authorization: Bearer <VANDROUKA_DEPLOY_TOKEN>
   │   body: { "ref": "<sha>", "repo": "<owner/name>", "branch": "deploy" }
   ▼
Express server: POST /api/deploy        (server/src/routes/deploy.ts)
   │   verifies DEPLOY_SECRET bearer token
   │   responds 202 (deploy_started) immediately
   │   spawns `bash /var/www/vandrouka-git/deploy.sh`
   ▼
deploy.sh
   │   git pull deploy → rsync server src → install/build client & server
   │   → run Payload migrations → pm2 delete vandrouka-server ; start
   │   → pm2 restart vandrouka-client → CSS + HTTP sanity checks
   ▼
Express (new build) listening on :4000
   │
   ▼
GitHub Actions: poll <VANDROUKA_PUBLIC_URL>/api/health
                up to 24 attempts × 10s
                = fail run if prod doesn't come back within ~5 min
```

The endpoint refuses any branch other than `deploy`, refuses concurrent deploys (HTTP 409 `DEPLOY_IN_PROGRESS`), and returns HTTP 503 `DEPLOY_NOT_CONFIGURED` if `DEPLOY_SECRET` is missing on the server. Logs go to `/tmp/vandrouka-deploy.log` and are readable via `GET /api/deploy/log` (bearer-authenticated) or via `GET /api/deploy/status` (bearer-authenticated, includes live `pm2 jlist` snapshot).

### Merge → auto-deploy flow (daily use)

```bash
# 1. On main, with passing checks:
git checkout main
git pull origin main

cd client
npm run type-check
npm run check:i18n
npm run build
cd ..

# 2. Merge into deploy and push — auto-deploy fires automatically:
git checkout deploy
git merge --ff-only main
git push origin deploy
git checkout main
```

After `git push origin deploy`, watch the **Actions** tab in GitHub — the `Deploy production` workflow will show the run. A green check means the production health check passed; a red X means either the webhook refused (check the run log) or `/api/health` did not return 200 within the polling window (SSH in and inspect `pm2 logs vandrouka-server`, `pm2 logs vandrouka-client`, and `/tmp/vandrouka-deploy.log`).

### One-time setup (do this once per environment)

These steps are required **only the first time** auto-deploy is enabled. After that, pushes to `deploy` deploy themselves.

#### 1. On the production VPS (`87.232.65.200`)

```bash
ssh -i ~/.ssh/vandrouka_deploy root@87.232.65.200
```

Add the deploy secret and runtime env to the server's `.env` (after the existing `vandrouka-server` env block). Pick a long random token — it is shared with GitHub:

```bash
DEPLOY_SECRET="$(openssl rand -hex 32)"
echo "DEPLOY_SECRET=${DEPLOY_SECRET}" >> /var/www/vandrouka/server/.env
# Optional overrides (defaults shown):
echo "DEPLOY_DIR=/var/www/vandrouka-git" >> /var/www/vandrouka/server/.env
echo "DEPLOY_SCRIPT_PATH=/var/www/vandrouka-git/deploy.sh" >> /var/www/vandrouka/server/.env
echo "DEPLOY_LOG_PATH=/tmp/vandrouka-deploy.log" >> /var/www/vandrouka/server/.env
echo "DEPLOY_TIMEOUT_MS=900000" >> /var/www/vandrouka/server/.env
echo "${DEPLOY_SECRET}" > /root/.vandrouka_deploy_secret   # keep for the next step
cat /root/.vandrouka_deploy_secret   # copy this value
```

Restart Express so it picks up the new env:

```bash
pm2 restart vandrouka-server --update-env
curl -s http://127.0.0.1:4000/api/health
```

Verify the webhook refuses unauthorized requests (should return `401`):

```bash
curl -i -X POST http://127.0.0.1:4000/api/deploy \
  -H "Content-Type: application/json" \
  -d '{"branch":"deploy"}'
```

#### 2. Allow GitHub Actions through your firewall / Nginx (optional)

The webhook is exposed on the same host as `/api/health`. If your Nginx config already proxies `https://vandrouka.by/api/*` to Express :4000, no change is needed. The webhook URL used by GitHub must be publicly reachable:

```
https://vandrouka.by/api/deploy
```

(Adjust the host if you serve from `beltripplanner.com` or another domain.)

#### 3. In the GitHub repository

Go to **Settings → Secrets and variables → Actions → New repository secret** and add three secrets:

| Name | Value |
|------|-------|
| `VANDROUKA_DEPLOY_URL` | `https://vandrouka.by/api/deploy` (the public webhook URL) |
| `VANDROUKA_DEPLOY_TOKEN` | The `DEPLOY_SECRET` value from step 1 (the random hex string) |
| `VANDROUKA_PUBLIC_URL` | `https://vandrouka.by` (used to poll `/api/health` post-deploy) |

Commit `.github/workflows/deploy.yml` (already in this repo) and push to `deploy`. The first run will fire on the same push that introduces the workflow.

### Manual fallback

If the webhook is unreachable, GitHub Actions is misconfigured, or you need to deploy from the VPS directly:

```bash
ssh -i ~/.ssh/vandrouka_deploy root@87.232.65.200
cd /var/www/vandrouka-git
./deploy.sh
```

You can also trigger the workflow manually from the **Actions** tab using `workflow_dispatch`, or call the webhook directly:

```bash
curl -X POST https://vandrouka.by/api/deploy \
  -H "Authorization: Bearer ${DEPLOY_SECRET}" \
  -H "Content-Type: application/json" \
  -d '{"branch":"deploy"}'
```

### Observability

- **Workflow log**: GitHub Actions → `Deploy production` → latest run.
- **Server-side deploy log**: `/tmp/vandrouka-deploy.log` on the VPS, or `GET https://vandrouka.by/api/deploy/log` with the bearer token.
- **Live status**: `GET /api/deploy/status` (bearer) returns `deployInProgress`, current `gitHash`, `pm2 jlist` snapshot, paths.
- **Health**: `GET /api/health` returns `{ ok, email }`.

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
- `DEPLOY_SECRET` lives **only** on the VPS in `/var/www/vandrouka/server/.env` and in the GitHub Actions secret `VANDROUKA_DEPLOY_TOKEN`. Never commit it, never log it, never expose it to the client bundle.
- If `DEPLOY_SECRET` is rotated, update both the VPS `.env` and the GitHub `VANDROUKA_DEPLOY_TOKEN` secret, then `pm2 restart vandrouka-server --update-env`.

---

## What NOT to do

- Do not `git add .env` or any secret file
- Do not commit `node_modules/`, `.next/`, `dist/`, `*.tsbuildinfo`
- Do not commit `DEPLOY_SECRET` or `VANDROUKA_DEPLOY_TOKEN` to the repo
- Do not force-push `deploy` without explicit reason and confirmation (auto-deploy will fire on the new HEAD)
- Do not run `npm run build` on VPS without first pulling `deploy`
- Do not skip `npm run type-check` and `npm run check:i18n` before merging to deploy
- Do not disable webhook token verification in `server/src/routes/deploy.ts` to "fix" a misconfigured secret — rotate the secret instead

---

## GitHub Repository

`https://github.com/ChunChunMaruOfficial/vandrouka`

VPS deploy key: `/root/.ssh/vandrouka_github` (read-only, registered on GitHub)
