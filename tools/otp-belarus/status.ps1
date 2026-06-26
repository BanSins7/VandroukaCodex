$ErrorActionPreference = "Stop"

$Root = Split-Path -Parent $MyInvocation.MyCommand.Path
$Port = if ($env:OTP_PORT) { $env:OTP_PORT } else { "8080" }
$Files = "otp-shaded.jar", "belarus-latest.osm.pbf", "graph.obj"

foreach ($Name in $Files) {
  $Path = Join-Path $Root $Name
  if (Test-Path $Path) {
    $Item = Get-Item $Path
    Write-Output "$Name OK $($Item.Length) bytes"
  } else {
    Write-Output "$Name MISSING"
  }
}

$Gtfs = Get-ChildItem -Path $Root -Filter "*.zip" -File -ErrorAction SilentlyContinue
if ($Gtfs) {
  foreach ($Feed in $Gtfs) {
    Write-Output "GTFS OK $($Feed.Name) $($Feed.Length) bytes"
  }
} else {
  Write-Output "GTFS MISSING add one or more *.zip files"
}

try {
  $Body = '{"query":"query Health { __typename }"}'
  Invoke-RestMethod `
    -Uri "http://127.0.0.1:$Port/otp/transmodel/v3" `
    -Method Post `
    -ContentType "application/json" `
    -Body $Body `
    -TimeoutSec 3 | Out-Null
  Write-Output "OTP HTTP OK port $Port"
} catch {
  Write-Output "OTP HTTP UNAVAILABLE port $Port"
}
