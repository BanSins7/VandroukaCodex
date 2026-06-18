$ErrorActionPreference = "Stop"

$Root = Split-Path -Parent $MyInvocation.MyCommand.Path
$Java = "C:\Program Files\Eclipse Adoptium\jdk-21.0.11.10-hotspot\bin\java.exe"
$Jar = Join-Path $Root "otp-shaded.jar"
$Osm = Join-Path $Root "belarus-latest.osm.pbf"
$Gtfs = Join-Path $Root "belarus_gtfs.zip"

if (!(Test-Path $Java)) {
  throw "Java 21 was not found at $Java"
}

if (!(Test-Path $Jar)) {
  throw "OpenTripPlanner jar is missing: $Jar"
}

if (!(Test-Path $Osm)) {
  throw "Belarus OSM extract is missing: $Osm"
}

if (!(Get-Command node -ErrorAction SilentlyContinue)) {
  throw "Node.js was not found in PATH and is required to prepare GTFS."
}

& node (Join-Path $Root "prepare-gtfs.mjs")

if (!(Test-Path $Gtfs)) {
  throw "Prepared GTFS zip was not created: $Gtfs"
}

& $Java -Xmx6G -jar $Jar --build --save $Root
