#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

echo "[pre-push] Release gate..."
node qa/run-production-static.mjs

if [ -n "${EVENT_DOCX_PATH:-}" ]; then
  if [ ! -f "$EVENT_DOCX_PATH" ]; then
    echo "[pre-push] ERROR: EVENT_DOCX_PATH does not exist: $EVENT_DOCX_PATH"
    exit 4
  fi
  echo "[pre-push] Reproducing event snapshot from EVENT_DOCX_PATH..."
  python tools/generate_events_from_docx.py \
    "$EVENT_DOCX_PATH" \
    --out /tmp/beltrip-events-check.json >/tmp/beltrip-events-check.log
  node - <<'NODE'
const fs = require('fs');
const canonical = JSON.parse(fs.readFileSync('data/events-2024-05-05.json','utf8'));
const regenerated = JSON.parse(fs.readFileSync('/tmp/beltrip-events-check.json','utf8'));
if (canonical.sourceSha256 !== regenerated.sourceSha256) throw new Error('Event source SHA mismatch');
if (regenerated.generatedEventCount !== 179 || regenerated.events?.length !== 179) throw new Error('Event count mismatch');
if (JSON.stringify(canonical.events) !== JSON.stringify(regenerated.events)) throw new Error('Canonical event snapshot is not reproducible');
console.log('[pre-push] Event snapshot reproducible from supplied DOCX: 179 source rows');
NODE
  rm -f /tmp/beltrip-events-check.json /tmp/beltrip-events-check.log
else
  echo "[pre-push] EVENT_DOCX_PATH not set; using the committed SHA-locked canonical snapshot."
  echo "[pre-push] Set EVENT_DOCX_PATH=/path/to/source.docx to run byte-for-byte regeneration QA."
fi

echo "[pre-push] Secret hygiene..."
for secret in client/.env.local server/.env.local server/geoapify.local.key; do
  if [ -e "$secret" ]; then
    echo "[pre-push] ERROR: local secret file present: $secret"
    exit 3
  fi
done

if find . -type f \
  \( -name '*.pem' -o -name '*.p12' -o -name '*.pfx' \) \
  -not -path './qa/*' -print -quit | grep -q .; then
  echo "[pre-push] ERROR: credential-like certificate material found in push tree"
  exit 3
fi

echo "[pre-push] PASS. Dependency-backed npm builds still run in CI/VPS during deploy."
