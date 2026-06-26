$ErrorActionPreference = "Stop"

$Root = Split-Path -Parent $MyInvocation.MyCommand.Path
$Java = if ($env:JAVA_BIN) { $env:JAVA_BIN } else { "java" }
$Jar = Join-Path $Root "otp-shaded.jar"
$Osm = Join-Path $Root "belarus-latest.osm.pbf"
$Gtfs = Join-Path $Root "belarus_gtfs.zip"

if (!(Get-Command $Java -ErrorAction SilentlyContinue)) {
  throw "Java 21+ was not found. Set JAVA_BIN or add java to PATH."
}

if (!(Test-Path $Jar)) {
  throw "OpenTripPlanner jar is missing: $Jar. Run .\tools\otp-belarus\setup.ps1."
}

if (!(Test-Path $Osm)) {
  throw "Belarus OSM extract is missing: $Osm. Run .\tools\otp-belarus\setup.ps1."
}

if (!(Get-Command node -ErrorAction SilentlyContinue)) {
  throw "Node.js was not found in PATH and is required to prepare GTFS."
}

& node (Join-Path $Root "prepare-gtfs.mjs")

if (!(Test-Path $Gtfs)) {
  throw "Prepared GTFS zip was not created: $Gtfs"
}

& $Java -Xmx6G -jar $Jar --build --save $Root
