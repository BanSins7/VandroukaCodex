# Production deployment runbook

Read this only for an explicitly authorized release. A push to branch `deploy` releases to https://beltripplanner.com.

## How a release works

1. GitHub Actions (`.github/workflows/deploy.yml`) checks types, tests, builds and the release gate of the exact commit.
2. It calls `POST /remote-api/deploy` with the full commit SHA. The server accepts only the configured repository, branch `deploy` and the bearer token, and refuses a second release while one runs.
3. The runner on the server builds the commit in its own folder while the current version stays online: `npm ci`, types and builds for `server/` and `client/`, then `node qa/run-production-static.mjs`, then the preflight of catalog translations.
4. It stops PM2, creates and validates a fresh database dump, applies the SQL and Payload migrations, syncs site content and events, and starts the new version.
5. It checks `/api/health` and `/auth`. If anything fails after the stop, it restores the dump and the previous PM2 processes and reports `rolled_back`.
6. GitHub Actions waits for the result and turns red unless this exact commit is active.

The runner is a copy of `deploy.sh` from the last healthy release. A change in `deploy.sh` therefore takes effect one release later.

## Places on the server

| Path | Purpose |
|---|---|
| `/var/www/vandrouka-git` | Git checkout, `client/.env.local` |
| `/var/www/vandrouka-releases/` | One folder per release, the newest five are kept |
| `/var/www/vandrouka-current` | Link to the active release |
| `/var/www/vandrouka/server` | Server environment `.env.production` and uploads |
| `/var/lib/vandrouka-deploy/` | Runner, `status.json`, `last-good-sha`, `deploy.log` |
| `/var/backups/vandrouka/postgres/` | Database dumps |

PM2 runs `vandrouka-client` on port 3000 and `vandrouka-server` on port 4000. The server starts the background worker as a child process, so two `node` processes belong to it. `BACKGROUND_WORKER=external` together with `npm run start:worker` runs the worker under PM2 instead.

## Before a release

- The checks of the branch are green and the commit is based on the latest `origin/deploy`.
- `client` and `server` are released together, as the runner does.
- `SERVICE_TOKEN` has the same value for both. It signs the visitor address for the login limits. With different values all visitors share one limit.
- nginx passes `X-Real-IP $remote_addr` to the site. Without it the login limits count all visitors as one.
- `PUBLIC_APP_URL` of the server is the public HTTPS address. Links in e-mails are built from it.
- `ADMIN_ALLOWED_IPS` of the client is set, otherwise the admin panel stays closed.
- A recent dump and a copy of the uploads exist outside the server.

## After a release

```bash
pm2 list
pm2 logs vandrouka-server --lines 100 --nostream
pm2 logs vandrouka-client --lines 100 --nostream
nginx -t
curl -fsS https://beltripplanner.com/api/health
curl -I https://beltripplanner.com/en/auth
```

Look at the restart count again after a minute. The server log must show that the worker finished its database step. Open the site, sign in, open a trip with its route and chat.

Status and log without SSH, with the deploy token: `GET /remote-api/deploy/status`, `GET /remote-api/deploy/log`.

## Set up a server for automatic releases

```bash
cd /var/www/vandrouka-git
git fetch origin deploy && git checkout deploy && git pull --ff-only origin deploy
bash scripts/bootstrap-autodeploy-vps.sh --rotate-secret --deploy-now
```

Then set two GitHub Actions secrets: `VANDROUKA_DEPLOY_TOKEN` with the value of `/root/.vandrouka_deploy_secret`, and `VANDROUKA_PUBLIC_URL` with `https://beltripplanner.com`. After a rotation update the secret in GitHub as well.

From Windows, `.\scripts\publish-production.ps1 "fix: describe the change"` runs the checks, commits and pushes `deploy`.

## Release the official catalog and the event source

Needs a verified dump. After a normal release:

```bash
CONFIRM_DB_BACKUP=1 PUBLIC_URL=https://beltripplanner.com ./scripts/release-official-content.sh
```

It imports the curated Belarus.by registry, takes only photos with approved rights, refuses partial publication, rebuilds the knowledge of Alesya, syncs the 179 source events and checks the public pages. Exit code 3 means that content waits for review: the release of content is then not complete.

## Never

- Commit `.env` files, tokens or dumps.
- Force-push `deploy`, or build inside the active release folder.
- Switch off the token check of the deploy endpoint to work around a wrong secret. Rotate the secret.
