#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
OTP_VERSION="${OTP_VERSION:-2.8.1}"
JAR="$ROOT/otp-shaded.jar"
OSM="$ROOT/belarus-latest.osm.pbf"

command -v curl >/dev/null 2>&1 || {
  echo "curl was not found in PATH." >&2
  exit 1
}

if [[ ! -f "$JAR" ]]; then
  echo "Downloading OpenTripPlanner $OTP_VERSION..."
  curl --fail --location --retry 3 \
    "https://repo1.maven.org/maven2/org/opentripplanner/otp-shaded/$OTP_VERSION/otp-shaded-$OTP_VERSION.jar" \
    --output "$JAR"
fi

if [[ ! -f "$OSM" ]]; then
  echo "Downloading Belarus OpenStreetMap extract..."
  curl --fail --location --retry 3 \
    "https://download.geofabrik.de/europe/belarus-latest.osm.pbf" \
    --output "$OSM"
fi

echo "OTP inputs ready. Run ./tools/otp-belarus/build.sh."
