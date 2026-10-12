#!/usr/bin/env bash
set -Eeuo pipefail

REPO_DIR="${DEPLOY_DIR:-/var/www/vandrouka-git}"
RELEASES_DIR="${DEPLOY_RELEASES_DIR:-/var/www/vandrouka-releases}"
SHARED_SERVER_DIR="${DEPLOY_SHARED_SERVER_DIR:-/var/www/vandrouka/server}"
STATE_DIR="${DEPLOY_STATE_DIR:-/var/lib/vandrouka-deploy}"
STATE_FILE="$STATE_DIR/status.json"
LAST_GOOD_FILE="$STATE_DIR/last-good-sha"
LOCK_FILE="$STATE_DIR/deploy.lock"
CURRENT_LINK="${DEPLOY_CURRENT_LINK:-/var/www/vandrouka-current}"
PUBLIC_URL="${PUBLIC_URL:-https://beltripplanner.com}"
EXPECTED_REPO="${DEPLOY_EXPECTED_REPO:-ChunChunMaruOfficial/vandrouka}"
TARGET_REF="${DEPLOY_REF:-}"
TARGET_REPO="${DEPLOY_REPO:-$EXPECTED_REPO}"
TARGET_BRANCH="${DEPLOY_BRANCH:-deploy}"
CLIENT_ENV_SOURCE="${DEPLOY_CLIENT_ENV_SOURCE:-$REPO_DIR/client/.env.local}"
SERVER_ENV_SOURCE="${DEPLOY_SERVER_ENV_SOURCE:-$SHARED_SERVER_DIR/.env.production}"
RUN_ID="$(date -u +%Y%m%dT%H%M%SZ)-$$"
SWITCH_STARTED=0
MUTATION_STARTED=0
DB_BACKUP=""
PM2_DUMP_BACKUP=""
RELEASE_DIR=""
TARGET_SHA=""
PREVIOUS_SHA=""
ROLLBACK_OK=0

mkdir -p "$STATE_DIR" "$RELEASES_DIR"
chmod 700 "$STATE_DIR" || true

exec 9>"$LOCK_FILE"
if ! flock -n 9; then
  echo "[deploy] Another deployment already owns $LOCK_FILE"
  exit 75
fi

write_state() {
  local status="$1"
  local active_ref="${2:-}"
  local message="${3:-}"
  local finished="${4:-}"
  DEPLOY_STATE_STATUS="$status" \
  DEPLOY_STATE_TARGET="$TARGET_SHA" \
  DEPLOY_STATE_ACTIVE="$active_ref" \
  DEPLOY_STATE_PREVIOUS="$PREVIOUS_SHA" \
  DEPLOY_STATE_RELEASE="$RELEASE_DIR" \
  DEPLOY_STATE_RUN_ID="$RUN_ID" \
  DEPLOY_STATE_MESSAGE="$message" \
  DEPLOY_STATE_FINISHED="$finished" \
  DEPLOY_STATE_FILE="$STATE_FILE" \
  node <<'NODE'
const fs = require('fs');
const path = require('path');
const file = process.env.DEPLOY_STATE_FILE;
const now = new Date().toISOString();
let previous = {};
try { previous = JSON.parse(fs.readFileSync(file, 'utf8')); } catch {}
const value = {
  status: process.env.DEPLOY_STATE_STATUS || 'unknown',
  targetRef: process.env.DEPLOY_STATE_TARGET || null,
  activeRef: process.env.DEPLOY_STATE_ACTIVE || null,
  previousRef: process.env.DEPLOY_STATE_PREVIOUS || null,
  releaseDir: process.env.DEPLOY_STATE_RELEASE || null,
  runId: process.env.DEPLOY_STATE_RUN_ID || null,
  message: process.env.DEPLOY_STATE_MESSAGE || null,
  startedAt: previous.startedAt || now,
  updatedAt: now,
  finishedAt: process.env.DEPLOY_STATE_FINISHED === '1' ? now : null,
};
fs.mkdirSync(path.dirname(file), { recursive: true });
const tmp = `${file}.${process.pid}.tmp`;
fs.writeFileSync(tmp, JSON.stringify(value, null, 2) + '\n', { mode: 0o600 });
fs.renameSync(tmp, file);
NODE
}

ensure_build_swap() {
  if swapon --show | grep -q '/swapfile2'; then
    return 0
  fi
  echo "[deploy] Adding 3G emergency swap for production builds..."
  fallocate -l 3G /swapfile2
  chmod 600 /swapfile2
  mkswap /swapfile2 >/dev/null
  swapon /swapfile2
}

wait_http() {
  local url="$1"
  local attempts="${2:-30}"
  local delay="${3:-3}"
  local i
  for i in $(seq 1 "$attempts"); do
    if curl -fsS --max-time 8 "$url" >/dev/null 2>&1; then
      return 0
    fi
    echo "[deploy] Waiting for $url ($i/$attempts)..."
    sleep "$delay"
  done
  return 1
}

capture_database_url() {
  (cd "$RELEASE_DIR/server" && NODE_ENV=production APP_ENV=production npx tsx -e \
    "import('./src/env.js').then(() => process.stdout.write(process.env.DATABASE_URL ?? ''))")
}

validate_database_backup() {
  local backup="$1"
  local database_url="$2"
  local safe_run_id
  local verify_db
  local prod_counts
  local verify_counts
  local diff_file
  local restore_log
  local count_sql

  safe_run_id="${RUN_ID//[^a-zA-Z0-9_]/_}"
  verify_db="vandrouka_backup_verify_${safe_run_id}"
  prod_counts="$(mktemp)"
  verify_counts="$(mktemp)"
  diff_file="$STATE_DIR/backup-verify-diff-$RUN_ID.txt"
  restore_log="$STATE_DIR/backup-verify-$RUN_ID.log"

  count_sql="
SELECT format(
  'SELECT %L AS table_name, count(*)::bigint AS rows FROM %I.%I;',
  table_schema || '.' || table_name,
  table_schema,
  table_name
)
FROM information_schema.tables
WHERE table_schema IN ('public','cms')
  AND table_type='BASE TABLE'
ORDER BY table_schema, table_name;
"

  echo "[deploy] Verifying backup archive integrity..."

  if ! pg_restore --list "$backup" >/dev/null 2>&1; then
    echo "[deploy] ERROR: database backup archive is unreadable."
    rm -f "$prod_counts" "$verify_counts"
    return 1
  fi

  sudo -u postgres dropdb --if-exists "$verify_db" >/dev/null 2>&1 || true

  if ! sudo -u postgres createdb -T template0 "$verify_db"; then
    echo "[deploy] ERROR: could not create backup verification database."
    rm -f "$prod_counts" "$verify_counts"
    return 1
  fi

  echo "[deploy] Restoring backup into isolated verification database..."

  if ! cat "$backup" | sudo -u postgres pg_restore \
    --no-owner \
    --no-privileges \
    --exit-on-error \
    --dbname="$verify_db" \
    >"$restore_log" 2>&1
  then
    echo "[deploy] ERROR: backup cannot be fully restored."
    tail -n 40 "$restore_log" || true
    sudo -u postgres dropdb --if-exists "$verify_db" >/dev/null 2>&1 || true
    rm -f "$prod_counts" "$verify_counts"
    return 1
  fi

  echo "[deploy] Comparing production table counts with restored snapshot..."

  if ! (
    psql "$database_url" -Atc "$count_sql" \
      | psql "$database_url" -AtF '|' \
      > "$prod_counts"
  ); then
    echo "[deploy] ERROR: could not inventory production database."
    sudo -u postgres dropdb --if-exists "$verify_db" >/dev/null 2>&1 || true
    rm -f "$prod_counts" "$verify_counts"
    return 1
  fi

  if ! (
    sudo -u postgres psql "$verify_db" -Atc "$count_sql" \
      | sudo -u postgres psql "$verify_db" -AtF '|' \
      > "$verify_counts"
  ); then
    echo "[deploy] ERROR: could not inventory restored backup."
    sudo -u postgres dropdb --if-exists "$verify_db" >/dev/null 2>&1 || true
    rm -f "$prod_counts" "$verify_counts"
    return 1
  fi

  sort -o "$prod_counts" "$prod_counts"
  sort -o "$verify_counts" "$verify_counts"

  if ! diff -u "$prod_counts" "$verify_counts" > "$diff_file"; then
    echo "[deploy] ERROR: backup does not contain the exact pre-deploy database state."
    echo "[deploy] Backup validation diff:"
    head -n 120 "$diff_file" || true

    sudo -u postgres dropdb --if-exists "$verify_db" >/dev/null 2>&1 || true
    rm -f "$prod_counts" "$verify_counts"
    return 1
  fi

  sudo -u postgres dropdb --if-exists "$verify_db" >/dev/null 2>&1 || true
  rm -f "$prod_counts" "$verify_counts" "$diff_file"

  echo "[deploy] Database backup verification passed."
  return 0
}

restore_database() {
  if [ -z "$DB_BACKUP" ] || [ ! -f "$DB_BACKUP" ]; then
    echo "[rollback] No database backup is available; database restore skipped."
    return 0
  fi
  local database_url
  database_url="$(capture_database_url)"
  if [ -z "$database_url" ]; then
    echo "[rollback] DATABASE_URL could not be loaded; database restore failed."
    return 1
  fi
  echo "[rollback] Restoring pre-deploy database snapshot: $DB_BACKUP"

  # Extensions (for example pgvector) can be owned by postgres while the
  # application connects using a restricted DB role. Keep installed
  # extensions intact during rollback and restore the rest of the dump.
  local restore_list
  local restore_rc

  restore_list="$(mktemp)"

  if ! pg_restore --list "$DB_BACKUP" \
    | awk '!/ EXTENSION / && !/ SCHEMA /' \
    > "$restore_list"
  then
    echo "[rollback] ERROR: could not build restore TOC."
    rm -f "$restore_list"
    return 1
  fi

  # CRITICAL SAFETY:
  # --clean is destructive. It MUST run in one PostgreSQL transaction.
  # If any DROP/CREATE/COPY step fails, PostgreSQL rolls the whole restore
  # transaction back instead of leaving production half-deleted.
  if pg_restore \
    --clean \
    --if-exists \
    --single-transaction \
    --no-owner \
    --no-privileges \
    --exit-on-error \
    --use-list="$restore_list" \
    --dbname="$database_url" \
    "$DB_BACKUP"
  then
    restore_rc=0
  else
    restore_rc=$?
    echo "[rollback] Database restore failed atomically; restore transaction was rolled back."
  fi

  rm -f "$restore_list"
  return "$restore_rc"
}

restore_pm2() {
  if [ -z "$PM2_DUMP_BACKUP" ] || [ ! -f "$PM2_DUMP_BACKUP" ]; then
    echo "[rollback] PM2 snapshot missing."
    return 1
  fi
  local pm2_home="${PM2_HOME:-$HOME/.pm2}"
  mkdir -p "$pm2_home"
  echo "[rollback] Restoring previous PM2 process definitions..."
  pm2 delete vandrouka-client vandrouka-server >/dev/null 2>&1 || true
  cp -a "$PM2_DUMP_BACKUP" "$pm2_home/dump.pm2"
  pm2 resurrect
  pm2 save
  wait_http "http://127.0.0.1:4000/api/health" 30 3
  wait_http "http://127.0.0.1:3000/auth" 30 3
}

rollback() {
  local reason="$1"
  set +e
  echo "[rollback] Candidate failed: $reason"
  pm2 delete vandrouka-client vandrouka-server >/dev/null 2>&1 || true

  local db_rc=0
  local pm2_rc=0
  if [ "$MUTATION_STARTED" -eq 1 ]; then
    restore_database || db_rc=$?
  fi
  restore_pm2 || pm2_rc=$?

  if [ "$db_rc" -eq 0 ] && [ "$pm2_rc" -eq 0 ]; then
    ROLLBACK_OK=1
    local active="$PREVIOUS_SHA"
    write_state "rolled_back" "$active" "$reason" 1
    echo "[rollback] Previous production version is healthy again."
  else
    write_state "failed" "" "rollback failed: $reason" 1
    echo "[rollback] ERROR: rollback incomplete (db=$db_rc pm2=$pm2_rc)."
  fi
  set -e
}

cleanup_failed_candidate() {
  set +e
  if [ -n "$RELEASE_DIR" ] && [ -d "$RELEASE_DIR" ]; then
    git -C "$REPO_DIR" worktree remove --force "$RELEASE_DIR" >/dev/null 2>&1 || rm -rf "$RELEASE_DIR"
    git -C "$REPO_DIR" worktree prune >/dev/null 2>&1 || true
  fi
  set -e
}

on_error() {
  local rc="$1"
  local line="$2"
  trap - ERR TERM INT
  local reason="deploy error rc=$rc line=$line"
  if [ "$SWITCH_STARTED" -eq 0 ]; then
    echo "[deploy] Candidate rejected before production switch; current production was not touched."
    write_state "failed" "$PREVIOUS_SHA" "$reason" 1
    cleanup_failed_candidate
    exit "$rc"
  fi
  rollback "$reason"
  if [ "$ROLLBACK_OK" -eq 1 ]; then
    exit "$rc"
  fi
  exit 99
}

on_signal() {
  local signal="$1"
  trap - ERR TERM INT
  local reason="deploy interrupted by $signal"
  if [ "$SWITCH_STARTED" -eq 0 ]; then
    write_state "failed" "$PREVIOUS_SHA" "$reason" 1
    cleanup_failed_candidate
    exit 130
  fi
  rollback "$reason"
  exit 130
}

trap 'on_error $? $LINENO' ERR
trap 'on_signal TERM' TERM
trap 'on_signal INT' INT

echo "[deploy] Starting transactional deploy run=$RUN_ID at $(date -Is)"
echo "[deploy] repo=$TARGET_REPO branch=$TARGET_BRANCH requested_ref=${TARGET_REF:-auto}"

if [ "$TARGET_REPO" != "$EXPECTED_REPO" ]; then
  echo "[deploy] ERROR: repository refused: $TARGET_REPO"
  exit 2
fi
if [ "$TARGET_BRANCH" != "deploy" ]; then
  echo "[deploy] ERROR: branch refused: $TARGET_BRANCH"
  exit 2
fi
if [ ! -d "$REPO_DIR/.git" ]; then
  echo "[deploy] ERROR: $REPO_DIR is not a git repository"
  exit 2
fi
if [ ! -f "$SERVER_ENV_SOURCE" ]; then
  echo "[deploy] ERROR: production server env missing: $SERVER_ENV_SOURCE"
  exit 2
fi
if [ ! -f "$CLIENT_ENV_SOURCE" ]; then
  echo "[deploy] ERROR: production client env missing: $CLIENT_ENV_SOURCE"
  exit 2
fi

ensure_build_swap

echo "[deploy] Fetching deploy branch without modifying the active working tree..."
git -C "$REPO_DIR" fetch --prune origin deploy

if [ -n "$TARGET_REF" ]; then
  if ! [[ "$TARGET_REF" =~ ^[0-9a-fA-F]{40}$ ]]; then
    echo "[deploy] ERROR: DEPLOY_REF must be a full 40-character commit SHA"
    exit 2
  fi
  git -C "$REPO_DIR" cat-file -e "${TARGET_REF}^{commit}"
  if ! git -C "$REPO_DIR" merge-base --is-ancestor "$TARGET_REF" origin/deploy; then
    echo "[deploy] ERROR: requested SHA is not contained in origin/deploy"
    exit 2
  fi
  TARGET_SHA="$(git -C "$REPO_DIR" rev-parse "$TARGET_REF")"
else
  TARGET_SHA="$(git -C "$REPO_DIR" rev-parse origin/deploy)"
fi

if [ -f "$LAST_GOOD_FILE" ]; then
  PREVIOUS_SHA="$(tr -d '\r\n' < "$LAST_GOOD_FILE")"
else
  PREVIOUS_SHA="$(git -C "$REPO_DIR" rev-parse HEAD 2>/dev/null || true)"
fi

RELEASE_DIR="$RELEASES_DIR/${TARGET_SHA:0:12}-$RUN_ID"
write_state "running" "$PREVIOUS_SHA" "preparing candidate" 0

echo "[deploy] Creating isolated release worktree: $RELEASE_DIR"
git -C "$REPO_DIR" worktree prune
git -C "$REPO_DIR" worktree add --detach "$RELEASE_DIR" "$TARGET_SHA"

ln -s "$SERVER_ENV_SOURCE" "$RELEASE_DIR/server/.env"
if [ -d "$SHARED_SERVER_DIR/uploads" ]; then
  ln -s "$SHARED_SERVER_DIR/uploads" "$RELEASE_DIR/server/uploads"
else
  mkdir -p "$SHARED_SERVER_DIR/uploads"
  ln -s "$SHARED_SERVER_DIR/uploads" "$RELEASE_DIR/server/uploads"
fi
ln -s "$CLIENT_ENV_SOURCE" "$RELEASE_DIR/client/.env.local"

echo "[deploy] Candidate SHA: $TARGET_SHA"
echo "[deploy] Building candidate while the current production version stays online..."

cd "$RELEASE_DIR/server"
npm ci --prefer-offline
npm run type-check
npm run build

cd "$RELEASE_DIR/client"
npm ci --prefer-offline
npm run type-check
export NODE_OPTIONS="${NODE_OPTIONS:---max-old-space-size=2560}"
export NEXT_TELEMETRY_DISABLED=1
npx next build --no-lint
if [ ! -f .next/BUILD_ID ]; then
  echo "[deploy] ERROR: candidate client build has no .next/BUILD_ID"
  exit 1
fi

echo "[deploy] Running production static QA shipped with the candidate..."
cd "$RELEASE_DIR"
node qa/run-production-static.mjs

echo "[deploy] Preflight 2365 catalog source texts BEFORE any production downtime..."
cd "$RELEASE_DIR/server"
NODE_ENV=production APP_ENV=production node --env-file="$SERVER_ENV_SOURCE" scripts/preflightCatalogTranslations2365.mjs

write_state "running" "$PREVIOUS_SHA" "candidate built; entering transactional switch" 0

echo "[deploy] Loading DATABASE_URL from production server environment..."
DATABASE_URL="$(node --env-file="$SERVER_ENV_SOURCE" -e 'process.stdout.write(process.env.DATABASE_URL || "")')"
if [ -z "$DATABASE_URL" ]; then
  echo "[deploy] ERROR: DATABASE_URL is missing from $SERVER_ENV_SOURCE"
  exit 1
fi
export DATABASE_URL

echo "[deploy] Saving current PM2 definitions for automatic rollback..."
pm2 save
PM2_HOME_EFFECTIVE="${PM2_HOME:-$HOME/.pm2}"
PM2_DUMP_BACKUP="$STATE_DIR/pm2-before-$RUN_ID.json"
cp -a "$PM2_HOME_EFFECTIVE/dump.pm2" "$PM2_DUMP_BACKUP"
chmod 600 "$PM2_DUMP_BACKUP"

echo "[deploy] Stopping production only after the candidate has built successfully..."
SWITCH_STARTED=1
pm2 stop vandrouka-client vandrouka-server >/dev/null 2>&1 || true

cd "$RELEASE_DIR/server"
echo "[deploy] Creating pre-migration database backup while writes are stopped..."
BACKUP_BEFORE="$(ls -1t /var/backups/vandrouka/postgres/*.dump 2>/dev/null | head -1 || true)"
NODE_ENV=production APP_ENV=production npm run backup:db
DB_BACKUP="$(ls -1t /var/backups/vandrouka/postgres/*.dump 2>/dev/null | head -1 || true)"
if [ -z "$DB_BACKUP" ] || [ ! -f "$DB_BACKUP" ] || [ "$DB_BACKUP" = "$BACKUP_BEFORE" ]; then
  echo "[deploy] ERROR: a fresh database backup was not created"
  false
fi

echo "[deploy] Validating pre-migration database snapshot..."
if ! validate_database_backup "$DB_BACKUP" "$DATABASE_URL"; then
  echo "[deploy] ERROR: pre-migration database snapshot validation failed"
  false
fi

MUTATION_STARTED=1

echo "[deploy] Applying server SQL migrations..."
NODE_ENV=production APP_ENV=production npm run migrate

echo "[deploy] Checking legacy customer137-v3 marker (informational only)..."
if NODE_ENV=production APP_ENV=production npm run catalog:release:customer137-v3:status; then
  echo "[deploy] customer137-v3 marker is present."
else
  CUSTOMER137_STATUS=$?

  if [ "$CUSTOMER137_STATUS" -eq 20 ]; then
    echo "[deploy] customer137-v3 is not applied in the current catalog; obsolete one-shot release is intentionally skipped."
  else
    echo "[deploy] ERROR: customer137-v3 status check failed with code $CUSTOMER137_STATUS"
    false
  fi
fi

cd "$RELEASE_DIR/client"

run_client_production() {
  node --env-file="$CLIENT_ENV_SOURCE" - "$@" <<'NODE'
const { spawnSync } = require("node:child_process");

const args = process.argv.slice(2);
const command = args.shift();

if (!command) {
  process.exit(64);
}

const result = spawnSync(
  command,
  args,
  {
    stdio: "inherit",
    env: {
      ...process.env,
      NODE_ENV: "production",
    },
  },
);

process.exit(
  typeof result.status === "number"
    ? result.status
    : 1,
);
NODE
}

echo "[deploy] Applying Payload migrations and canonical CMS sync..."
run_client_production npm run payload:prepare-production
run_client_production npm run payload:migrate
run_client_production npm run payload:verify-schema
run_client_production npm run admin:migrate-content
run_client_production npm run admin:sync-site-content
run_client_production npm run cms:sync-events-document

echo "[deploy] Starting candidate release under PM2..."
pm2 delete vandrouka-client vandrouka-server >/dev/null 2>&1 || true
cd "$RELEASE_DIR/server"
NODE_ENV=production APP_ENV=production pm2 start dist/index.js \
  --name vandrouka-server \
  --cwd "$RELEASE_DIR/server" \
  --max-memory-restart 450M \
  --time

cd "$RELEASE_DIR/client"
NODE_ENV=production PORT=3000 pm2 start npm \
  --name vandrouka-client \
  --cwd "$RELEASE_DIR/client" \
  -- start

wait_http "http://127.0.0.1:4000/api/health" 40 3
wait_http "http://127.0.0.1:3000/auth" 40 3
wait_http "${PUBLIC_URL%/}/api/health" 20 3

SERVER_CWD="$(pm2 jlist | node -e '
let s="";process.stdin.on("data",d=>s+=d);process.stdin.on("end",()=>{const a=JSON.parse(s);const p=a.find(x=>x.name==="vandrouka-server");process.stdout.write(p?.pm2_env?.pm_cwd||"")})')"
CLIENT_CWD="$(pm2 jlist | node -e '
let s="";process.stdin.on("data",d=>s+=d);process.stdin.on("end",()=>{const a=JSON.parse(s);const p=a.find(x=>x.name==="vandrouka-client");process.stdout.write(p?.pm2_env?.pm_cwd||"")})')"
if [ "$SERVER_CWD" != "$RELEASE_DIR/server" ] || [ "$CLIENT_CWD" != "$RELEASE_DIR/client" ]; then
  echo "[deploy] ERROR: PM2 is not running the candidate release"
  false
fi

pm2 save
ln -sfn "$RELEASE_DIR" "$CURRENT_LINK"
printf '%s\n' "$TARGET_SHA" > "$LAST_GOOD_FILE"
chmod 600 "$LAST_GOOD_FILE"

# Promote the deploy runner only after the release itself is healthy. A broken
# candidate can therefore never replace the last-known-good deployment engine.
if [ -f "$RELEASE_DIR/deploy.sh" ]; then
  install -m 700 "$RELEASE_DIR/deploy.sh" "$STATE_DIR/deploy-runner.sh.new"
  mv -f "$STATE_DIR/deploy-runner.sh.new" "$STATE_DIR/deploy-runner.sh"
fi

write_state "success" "$TARGET_SHA" "candidate healthy" 1
MUTATION_STARTED=0
trap - ERR TERM INT

echo "[deploy] SUCCESS target=$TARGET_SHA release=$RELEASE_DIR"
echo "[deploy] Last-known-good marker updated: $LAST_GOOD_FILE"

echo "[deploy] Keeping the newest five release worktrees and pruning older inactive ones..."
mapfile -t release_dirs < <(find "$RELEASES_DIR" -mindepth 1 -maxdepth 1 -type d -printf '%T@ %p\n' | sort -nr | awk 'NR>5 {sub(/^[^ ]+ /, ""); print}')
for old_dir in "${release_dirs[@]}"; do
  if [ "$old_dir" = "$RELEASE_DIR" ]; then
    continue
  fi
  git -C "$REPO_DIR" worktree remove --force "$old_dir" >/dev/null 2>&1 || rm -rf "$old_dir"
done
git -C "$REPO_DIR" worktree prune

echo "[deploy] Done at $(date -Is)"
