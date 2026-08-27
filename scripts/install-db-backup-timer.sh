#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
SERVER_DIR="${SERVER_DIR:-/var/www/vandrouka/server}"
NPM_BIN="${NPM_BIN:-$(command -v npm || true)}"

if [ "$(id -u)" -ne 0 ]; then
  echo "[backup-timer] ERROR: run as root (systemd unit installation requires /etc/systemd/system)" >&2
  exit 2
fi
if [ -z "$NPM_BIN" ]; then
  echo "[backup-timer] ERROR: npm not found in PATH" >&2
  exit 3
fi
if [ ! -f "$ROOT_DIR/ops/systemd/vandrouka-db-backup.service" ]; then
  echo "[backup-timer] ERROR: service template missing" >&2
  exit 4
fi
if [ ! -f "$SERVER_DIR/package.json" ]; then
  echo "[backup-timer] ERROR: server runtime directory not found: $SERVER_DIR" >&2
  exit 5
fi

escape_sed() { printf '%s' "$1" | sed 's/[&|]/\\&/g'; }
server_escaped="$(escape_sed "$SERVER_DIR")"
npm_escaped="$(escape_sed "$NPM_BIN")"

sed \
  -e "s|__SERVER_DIR__|$server_escaped|g" \
  -e "s|__NPM_BIN__|$npm_escaped|g" \
  "$ROOT_DIR/ops/systemd/vandrouka-db-backup.service" \
  > /etc/systemd/system/vandrouka-db-backup.service
cp "$ROOT_DIR/ops/systemd/vandrouka-db-backup.timer" /etc/systemd/system/vandrouka-db-backup.timer
chmod 0644 /etc/systemd/system/vandrouka-db-backup.service /etc/systemd/system/vandrouka-db-backup.timer

systemctl daemon-reload
systemctl enable --now vandrouka-db-backup.timer
systemctl --no-pager status vandrouka-db-backup.timer || true
systemctl list-timers --all --no-pager | grep -F 'vandrouka-db-backup' || true

echo "[backup-timer] installed: daily around 03:20 with Persistent=true"
