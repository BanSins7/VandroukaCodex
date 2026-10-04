# Transactional production autodeploy

A push to `deploy` is verified by GitHub Actions first. The webhook accepts only the configured repository, the `deploy` branch and a full 40-character commit SHA.

The VPS runner builds the candidate in an isolated Git worktree while the current production release stays online. Only after server/client builds and every `qa/verify-*.mjs` script pass does it stop PM2, create a fresh database dump, apply migrations/content sync and switch PM2 to the candidate release.

If anything after the switch boundary fails, the runner restores the pre-deploy PostgreSQL dump and the pre-deploy PM2 dump, checks the old server/client health, and writes `rolled_back` into `/var/lib/vandrouka-deploy/status.json`. GitHub Actions then marks the deployment red while the previous healthy production version remains active.

Shared state:
- `/var/lib/vandrouka-deploy/deploy-runner.sh` — last-known-good deployment engine;
- `/var/lib/vandrouka-deploy/status.json` — persistent deployment state;
- `/var/lib/vandrouka-deploy/last-good-sha` — last successful commit;
- `/var/lib/vandrouka-deploy/deploy.log` — current deployment log;
- `/var/www/vandrouka-releases/` — versioned release worktrees;
- `/var/www/vandrouka-current` — symlink to the active release.

One-time VPS bootstrap after this patch is pushed:

```bash
cd /var/www/vandrouka-git
git fetch origin deploy
git checkout deploy
git pull --ff-only origin deploy
bash scripts/bootstrap-autodeploy-vps.sh --rotate-secret --deploy-now
```

Then copy `/root/.vandrouka_deploy_secret` into the GitHub Actions secret `VANDROUKA_DEPLOY_TOKEN`. Set `VANDROUKA_DEPLOY_URL=https://beltripplanner.com/api/deploy` and `VANDROUKA_PUBLIC_URL=https://beltripplanner.com`.


After the one-time bootstrap, publishing from Windows is one command:

```powershell
.\scripts\publish-production.ps1 "fix: describe patch"
```

The script runs production QA, server/client type-checks and builds, stages tracked changes plus safe new patch files, commits and pushes `deploy`. It intentionally excludes the known local scratch folders `photo-work/`, `vandrouka_*_patch/`, root ZIPs and `ROUND3_CHANGES.txt`.
