#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
JAVA_BIN="${JAVA_BIN:-java}"
JAR="$ROOT/otp-shaded.jar"
OSM="$ROOT/belarus-latest.osm.pbf"
GTFS="$ROOT/belarus_gtfs.zip"

command -v "$JAVA_BIN" >/dev/null 2>&1 || {
  echo "Java 21+ was not found. Set JAVA_BIN or add java to PATH." >&2
  exit 1
}
command -v node >/dev/null 2>&1 || {
  echo "Node.js was not found in PATH." >&2
  exit 1
}
[[ -f "$JAR" ]] || { echo "Missing $JAR. Run ./tools/otp-belarus/setup.sh." >&2; exit 1; }
[[ -f "$OSM" ]] || { echo "Missing $OSM. Run ./tools/otp-belarus/setup.sh." >&2; exit 1; }

node "$ROOT/prepare-gtfs.mjs"
[[ -f "$GTFS" ]] || { echo "Prepared GTFS was not created: $GTFS" >&2; exit 1; }

"$JAVA_BIN" -Xmx6G -jar "$JAR" --build --save "$ROOT"
