#!/usr/bin/env bash
set -euo pipefail
: "${APP_URL:=http://127.0.0.1:3000}"
: "${BACKEND_URL:=http://127.0.0.1:4000}"
: "${MAX_USERS:=500}"
: "${WS_USERS:=0}"
export APP_URL BACKEND_URL MAX_USERS WS_USERS
if ! command -v k6 >/dev/null 2>&1; then
  echo "k6 is not installed. Install k6 or use: node qa/load/node-load-500.mjs" >&2
  exit 2
fi
echo "[qa500] APP_URL=$APP_URL BACKEND_URL=$BACKEND_URL users=$MAX_USERS ws=$WS_USERS"
exec k6 run qa/load/k6-platform-500.js
