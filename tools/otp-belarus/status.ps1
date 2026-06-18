$ErrorActionPreference = "Stop"

$Root = Split-Path -Parent $MyInvocation.MyCommand.Path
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

