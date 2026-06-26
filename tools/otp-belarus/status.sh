#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PORT="${OTP_PORT:-8080}"
missing=0

for name in otp-shaded.jar belarus-latest.osm.pbf belarus_gtfs.zip graph.obj; do
  path="$ROOT/$name"
  if [[ -f "$path" ]]; then
    bytes="$(wc -c < "$path" | tr -d ' ')"
    echo "$name OK $bytes bytes"
  else
    echo "$name MISSING"
    missing=1
  fi
done

if command -v curl >/dev/null 2>&1; then
  if curl --silent --fail --max-time 3 \
    --header "Content-Type: application/json" \
    --data '{"query":"query Health { __typename }"}' \
    "http://127.0.0.1:$PORT/otp/transmodel/v3" >/dev/null; then
    echo "OTP HTTP OK port $PORT"
  else
    echo "OTP HTTP UNAVAILABLE port $PORT"
  fi
fi

exit "$missing"
