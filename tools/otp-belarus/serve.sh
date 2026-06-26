#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
JAVA_BIN="${JAVA_BIN:-java}"
PORT="${OTP_PORT:-8080}"
JAR="$ROOT/otp-shaded.jar"
GRAPH="$ROOT/graph.obj"

command -v "$JAVA_BIN" >/dev/null 2>&1 || {
  echo "Java 21+ was not found. Set JAVA_BIN or add java to PATH." >&2
  exit 1
}
[[ -f "$JAR" ]] || { echo "Missing $JAR. Run ./tools/otp-belarus/setup.sh." >&2; exit 1; }
[[ -f "$GRAPH" ]] || { echo "Missing $GRAPH. Run ./tools/otp-belarus/build.sh." >&2; exit 1; }

exec "$JAVA_BIN" -Xmx4G -jar "$JAR" --load --serve --port "$PORT" "$ROOT"
