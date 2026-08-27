#!/usr/bin/env bash
set -euo pipefail

REPO_DIR="/var/www/vandrouka-git"
SERVER_DIR="/var/www/vandrouka/server"
CLIENT_DIR="$REPO_DIR/client"

sync_git_repo() {
  local dir="$1"
  local branch="$2"

  cd "$dir"
  git fetch origin
  git checkout "$branch"
  git pull --ff-only origin "$branch"
}

ensure_build_swap() {
  if swapon --show | grep -q swapfile2; then
    return 0
  fi
  echo "[deploy] Adding 3G emergency swap for Next.js build..."
  fallocate -l 3G /swapfile2
  chmod 600 /swapfile2
  mkswap /swapfile2
  swapon /swapfile2
}

echo "[deploy] Starting deploy at $(date)"

if [ -d "$REPO_DIR/.git" ]; then
  echo "[deploy] Syncing deploy repo from origin/deploy..."
  sync_git_repo "$REPO_DIR" deploy
else
  echo "[deploy] ERROR: $REPO_DIR is not a git repository"
  exit 1
fi

# ── Sync server source from git tree → runtime dir ──
if [ -d "$REPO_DIR/server/src" ]; then
  echo "[deploy] Syncing server source → $SERVER_DIR/src..."
  rsync -a --delete --exclude '.git' "$REPO_DIR/server/src/" "$SERVER_DIR/src/"
  rsync -a --delete --exclude '.git' "$REPO_DIR/server/scripts/" "$SERVER_DIR/scripts/"
  rsync -a "$REPO_DIR/server/migrations/" "$SERVER_DIR/migrations/"
  rsync -a --exclude '.env' \
    "$REPO_DIR/server/package.json" \
    "$REPO_DIR/server/package-lock.json" \
    "$REPO_DIR/server/tsconfig.json" \
    "$REPO_DIR/server/tsconfig.build.json" \
    "$SERVER_DIR/"
  if [ -d "$REPO_DIR/server/landing" ]; then
    echo "[deploy] Syncing landing → $SERVER_DIR/landing..."
    rsync -a --delete \
      --exclude node_modules \
      --exclude dist \
      --exclude '.env' \
      "$REPO_DIR/server/landing/" "$SERVER_DIR/landing/"
  fi
else
  echo "[deploy] WARNING: server/src not found in git tree; skipping rsync"
fi

# Free RAM before builds (VPS OOM-kills next build → broken CSS for everyone).
echo "[deploy] Stopping PM2 services before build..."
pm2 stop vandrouka-client vandrouka-server 2>/dev/null || true
sync
echo 3 > /proc/sys/vm/drop_caches 2>/dev/null || true
ensure_build_swap

if [ -f "$SERVER_DIR/package.json" ]; then
  echo "[deploy] Installing server dependencies..."
  cd "$SERVER_DIR"
  npm install --prefer-offline

  echo "[deploy] Creating verified pre-migration database backup..."
  NODE_ENV=production APP_ENV=production npm run backup:db

  echo "[deploy] Applying server SQL migrations..."
  NODE_ENV=production npm run migrate

  echo "[deploy] Building landing..."
  LANDING_ENV_FILE="$SERVER_DIR/.env.production"
  if [ ! -f "$LANDING_ENV_FILE" ] && [ -f "$SERVER_DIR/.env" ]; then
    LANDING_ENV_FILE="$SERVER_DIR/.env"
  fi
  LANDING_PLATFORM_URL="$(grep -E '^FRONTEND_URL=' "$LANDING_ENV_FILE" 2>/dev/null | cut -d= -f2- | tr -d '"' || true)"
  LANDING_PLATFORM_URL="${LANDING_PLATFORM_URL:-https://beltripplanner.com}"
  echo "[deploy] Landing platform URL: $LANDING_PLATFORM_URL"
  cd "$SERVER_DIR/landing"
  npm install --prefer-offline
  VITE_PLATFORM_URL="$LANDING_PLATFORM_URL" npm run build
  cd "$SERVER_DIR"

  echo "[deploy] Building server (tsc only, landing already built)..."
  npx tsc -p tsconfig.build.json
else
  echo "[deploy] Server package.json not found; skipping server install/build"
fi

echo "[deploy] Installing client dependencies..."
cd "$CLIENT_DIR"
npm install --prefer-offline

echo "[deploy] Applying explicit Payload migrations..."
NODE_ENV=production npm run payload:prepare-production
NODE_ENV=production npm run payload:migrate

echo "[deploy] Migrating legacy blog content into Payload (source rows remain untouched)..."
NODE_ENV=production npm run admin:migrate-content

echo "[deploy] Syncing canonical editable site content into Payload..."
NODE_ENV=production npm run admin:sync-site-content

echo "[deploy] Syncing the supplied 05.05.2024 event document into Payload as historical archive..."
NODE_ENV=production npm run cms:sync-events-document

echo "[deploy] Building client (clean .next, no-lint to save RAM)..."
rm -rf .next
export NODE_OPTIONS="${NODE_OPTIONS:---max-old-space-size=2560}"
export NEXT_TELEMETRY_DISABLED=1
npx next build --no-lint

if [ ! -f .next/BUILD_ID ]; then
  echo "[deploy] ERROR: build failed — .next/BUILD_ID missing (likely OOM). Aborting."
  exit 1
fi
echo "[deploy] Client build OK: $(cat .next/BUILD_ID)"

echo "[deploy] Starting PM2 services..."
# Recreate server process so an old PM2 definition cannot keep executing the
# stale git-tree build instead of the runtime build prepared above.
pm2 delete vandrouka-server 2>/dev/null || true
cd "$SERVER_DIR"
NODE_ENV=production pm2 start dist/index.js \
  --name vandrouka-server \
  --cwd "$SERVER_DIR" \
  --max-memory-restart 450M \
  --time

cd "$REPO_DIR"
pm2 start vandrouka-client --update-env 2>/dev/null || pm2 restart vandrouka-client --update-env

echo "[deploy] Waiting 8s for startup..."
sleep 8

echo "[deploy] PM2 status:"
pm2 list

echo "[deploy] CSS sanity check..."
BUILD_ID="$(cat "$CLIENT_DIR/.next/BUILD_ID")"
MISSING=0
while IFS= read -r css_path; do
  css_file="$CLIENT_DIR/.next/static/css/$(basename "$css_path")"
  if [ ! -f "$css_file" ]; then
    echo "[deploy] ERROR: HTML references missing CSS: $css_path (build $BUILD_ID)"
    MISSING=1
  fi
done < <(curl -fsSL http://127.0.0.1:3000/auth | grep -oE '/_next/static/css/[^"]+\.css' | sort -u)

if [ "$MISSING" -ne 0 ]; then
  echo "[deploy] CSS mismatch — hard-restarting client..."
  pm2 stop vandrouka-client
  sleep 2
  pm2 start vandrouka-client --update-env
  sleep 4
fi

echo "[deploy] Recent server logs:"
pm2 logs vandrouka-server --lines 15 --nostream 2>&1 || true

echo "[deploy] Recent client logs:"
pm2 logs vandrouka-client --lines 15 --nostream 2>&1 || true

echo "[deploy] HTTP check:"
curl -fsSI http://127.0.0.1:3000/auth | head -4
curl -fsS http://127.0.0.1:4000/api/health | head -c 400; echo

if [ -x "$REPO_DIR/scripts/install-db-backup-timer.sh" ]; then
  echo "[deploy] Installing/updating daily database-backup timer..."
  SERVER_DIR="$SERVER_DIR" "$REPO_DIR/scripts/install-db-backup-timer.sh"
else
  echo "[deploy] WARNING: database-backup timer installer not found"
fi

if [ "${RUN_OFFICIAL_CONTENT_RELEASE:-0}" = "1" ]; then
  echo "[deploy] Running strict official catalog/event content release..."
  REPO_DIR="$REPO_DIR" SERVER_DIR="$SERVER_DIR" CLIENT_DIR="$CLIENT_DIR" \
    PUBLIC_URL="${PUBLIC_URL:-https://beltripplanner.com}" \
    CONFIRM_DB_BACKUP="${CONFIRM_DB_BACKUP:-0}" \
    "$REPO_DIR/scripts/release-official-content.sh"
else
  echo "[deploy] Official content release skipped. To execute it after an approved DB backup, run with RUN_OFFICIAL_CONTENT_RELEASE=1 CONFIRM_DB_BACKUP=1."
fi

echo "[deploy] Done at $(date)"
