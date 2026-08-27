param(
  [string]$ApiBase = "",
  [switch]$RequireAll,
  [switch]$SkipPhotos
)

$ErrorActionPreference = "Stop"
Set-StrictMode -Version Latest

function Invoke-Step {
  param(
    [Parameter(Mandatory = $true)][string]$Title,
    [Parameter(Mandatory = $true)][string]$Command,
    [Parameter(Mandatory = $false)][string[]]$Arguments = @()
  )

  Write-Host ""
  Write-Host "=== $Title ===" -ForegroundColor Cyan
  & $Command @Arguments
  if ($LASTEXITCODE -ne 0) {
    throw "$Title failed with exit code $LASTEXITCODE"
  }
}

$Repo = Split-Path -Parent $MyInvocation.MyCommand.Path
Push-Location $Repo
try {
  if (-not (Test-Path "server/package.json") -or -not (Test-Path "client/package.json")) {
    throw "Run this script from the Vandrouka project root (or keep the script in C:\vandrouka)."
  }
  if (-not (Test-Path "server/node_modules") -or -not (Test-Path "client/node_modules")) {
    throw "node_modules are missing. Install project dependencies before applying the content fix."
  }

  Write-Host "Vandrouka V10 cumulative content coverage fix" -ForegroundColor Green
  Write-Host "Repository: $Repo"
  Write-Host "This script does not touch .env files, dumps, backups or node_modules."

  Invoke-Step "Server database migrations" "npm.cmd" @("--prefix", "server", "run", "migrate")
  Invoke-Step "Payload/CMS migrations" "npm.cmd" @("--prefix", "client", "run", "payload:migrate")
  Invoke-Step "Sync canonical 2024 calendar (179 events)" "npm.cmd" @("--prefix", "client", "run", "cms:sync-events-document")

  Invoke-Step "Repair the five key legacy attraction cards" "npm.cmd" @(
    "--prefix", "server", "run", "catalog:apply:v9-key", "--", "--apply"
  )

  Invoke-Step "Import official Belarus.by taxonomy, UNESCO and protected-area coverage" "npm.cmd" @(
    "--prefix", "server", "run", "catalog:import:belarus-by", "--", "--apply", "--allow-large-change"
  )

  if (-not $SkipPhotos) {
    Invoke-Step "Import exact photos for key repaired attraction cards" "npm.cmd" @(
      "--prefix", "server", "run", "catalog:photos:v9-key", "--", "--apply"
    )

    $officialPhotoArgs = @("--prefix", "server", "run", "catalog:photos:belarus-by", "--", "--apply")
    if ($RequireAll) { $officialPhotoArgs += "--require-all" }
    Invoke-Step "Resolve photos for official UNESCO / parks / reserves cards" "npm.cmd" $officialPhotoArgs
  }

  Invoke-Step "Publish the five repaired key attraction cards" "npm.cmd" @(
    "--prefix", "server", "run", "catalog:publish:v9-key", "--", "--apply"
  )

  $publishOfficialArgs = @("--prefix", "server", "run", "catalog:publish:belarus-by", "--", "--apply")
  if ($RequireAll) { $publishOfficialArgs += "--require-all" }
  Invoke-Step "Publish ready Belarus.by / UNESCO / nature cards" "npm.cmd" $publishOfficialArgs

  $lodgingArgs = @("--prefix", "server", "run", "catalog:import:v10-lodging", "--", "--apply")
  if ($SkipPhotos) { $lodgingArgs += "--no-photos" }
  if ($RequireAll) { $lodgingArgs += "--require-all" }
  Invoke-Step "Import and publish V10 lodging inventory" "npm.cmd" $lodgingArgs

  Invoke-Step "Rebuild recommendation/RAG index" "npm.cmd" @("--prefix", "server", "run", "rag:index")

  $qaArgs = @("--prefix", "server", "run", "qa:content:v10", "--")
  if ($ApiBase.Trim()) { $qaArgs += "--api-base=$($ApiBase.TrimEnd('/'))" }
  Invoke-Step "V10 grounded content QA (DB + optional public API)" "npm.cmd" $qaArgs

  Write-Host ""
  Write-Host "V10 CONTENT COVERAGE FIX: GREEN" -ForegroundColor Green
  Write-Host "Calendar, UNESCO/protected-area coverage, lodging inventory and recommendation ordering passed the configured QA checks."
  if (-not $ApiBase.Trim()) {
    Write-Host "Public API/UI verification was not requested. Re-run with -ApiBase http://localhost:<server-port> to add API checks." -ForegroundColor Yellow
  }
}
finally {
  Pop-Location
}
