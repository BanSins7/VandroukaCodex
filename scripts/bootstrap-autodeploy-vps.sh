#!/usr/bin/env bash
set -euo pipefail

REPO_DIR="${DEPLOY_DIR:-/var/www/vandrouka-git}"
SERVER_ENV="${DEPLOY_SERVER_ENV_SOURCE:-/var/www/vandrouka/server/.env}"
STATE_DIR="${DEPLOY_STATE_DIR:-/var/lib/vandrouka-deploy}"
EXPECTED_REPO="${DEPLOY_EXPECTED_REPO:-ChunChunMaruOfficial/vandrouka}"
ROTATE_SECRET=0
DEPLOY_NOW=0

for arg in "$@"; do
  case "$arg" in
    --rotate-secret) ROTATE_SECRET=1 ;;
    --deploy-now) DEPLOY_NOW=1 ;;
    *) echo "Unknown option: $arg"; exit 2 ;;
  esac
done

if [ "$(id -u)" -ne 0 ]; then
  echo "Run this bootstrap as root."
  exit 1
fi
if [ ! -f "$REPO_DIR/deploy.sh" ] || [ ! -f "$SERVER_ENV" ]; then
  echo "Expected repo or server .env is missing."
  exit 1
fi

mkdir -p "$STATE_DIR" /var/www/vandrouka-releases
chmod 700 "$STATE_DIR"
install -m 700 "$REPO_DIR/deploy.sh" "$STATE_DIR/deploy-runner.sh"

upsert_env() {
  local key="$1"
  local value="$2"
  if grep -q "^${key}=" "$SERVER_ENV"; then
    sed -i "s#^${key}=.*#${key}=${value}#" "$SERVER_ENV"
  else
    printf '\n%s=%s\n' "$key" "$value" >> "$SERVER_ENV"
  fi
}

upsert_env DEPLOY_DIR "$REPO_DIR"
upsert_env DEPLOY_STATE_DIR "$STATE_DIR"
upsert_env DEPLOY_SCRIPT_PATH "$STATE_DIR/deploy-runner.sh"
upsert_env DEPLOY_LOG_PATH "$STATE_DIR/deploy.log"
upsert_env DEPLOY_EXPECTED_REPO "$EXPECTED_REPO"
upsert_env DEPLOY_TIMEOUT_MS "1800000"

if [ "$ROTATE_SECRET" -eq 1 ] || ! grep -q '^DEPLOY_SECRET=.' "$SERVER_ENV"; then
  secret="$(openssl rand -hex 32)"
  upsert_env DEPLOY_SECRET "$secret"
  umask 077
  printf '%s\n' "$secret" > /root/.vandrouka_deploy_secret
  echo "A fresh deploy token was written to /root/.vandrouka_deploy_secret"
  echo "Copy that value into GitHub secret VANDROUKA_DEPLOY_TOKEN."
fi

pm2 restart vandrouka-server --update-env
sleep 3

echo "Autodeploy VPS bootstrap installed."
echo "DEPLOY_SCRIPT_PATH=$STATE_DIR/deploy-runner.sh"
echo "DEPLOY_STATE_DIR=$STATE_DIR"
echo "DEPLOY_EXPECTED_REPO=$EXPECTED_REPO"

if [ "$DEPLOY_NOW" -eq 1 ]; then
  echo "Running the current origin/deploy candidate through the transactional runner..."
  DEPLOY_BRANCH=deploy DEPLOY_REPO="$EXPECTED_REPO" bash "$STATE_DIR/deploy-runner.sh"
fi
