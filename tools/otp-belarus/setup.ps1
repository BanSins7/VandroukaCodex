$ErrorActionPreference = "Stop"

$Root = Split-Path -Parent $MyInvocation.MyCommand.Path
$OtpVersion = if ($env:OTP_VERSION) { $env:OTP_VERSION } else { "2.8.1" }
$Jar = Join-Path $Root "otp-shaded.jar"
$Osm = Join-Path $Root "belarus-latest.osm.pbf"

if (!(Test-Path $Jar)) {
  Write-Output "Downloading OpenTripPlanner $OtpVersion..."
  Invoke-WebRequest `
    -Uri "https://repo1.maven.org/maven2/org/opentripplanner/otp-shaded/$OtpVersion/otp-shaded-$OtpVersion.jar" `
    -OutFile $Jar
}

if (!(Test-Path $Osm)) {
  Write-Output "Downloading Belarus OpenStreetMap extract..."
  Invoke-WebRequest `
    -Uri "https://download.geofabrik.de/europe/belarus-latest.osm.pbf" `
    -OutFile $Osm
}

Write-Output "OTP inputs ready. Run .\tools\otp-belarus\build.ps1."
