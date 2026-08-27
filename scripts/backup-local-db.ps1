param(
  [string]$ProjectRoot = "C:\vandrouka",
  [string]$ComposeService = "postgres",
  [int]$RetentionDays = 30
)

$ErrorActionPreference = "Stop"
if ($RetentionDays -lt 1) { throw "RetentionDays must be at least 1" }

$composeFile = Join-Path $ProjectRoot "docker-compose.yml"
if (-not (Test-Path -LiteralPath $composeFile)) { throw "docker-compose.yml not found: $composeFile" }

$backupDir = Join-Path $ProjectRoot "backups\postgres"
New-Item -ItemType Directory -Force -Path $backupDir | Out-Null

$stamp = (Get-Date).ToUniversalTime().ToString("yyyyMMdd'T'HHmmss'Z'")
$baseName = "vandrouka_$stamp"
$containerDump = "/tmp/$baseName.dump"
$localDump = Join-Path $backupDir "$baseName.dump"
$checksumFile = Join-Path $backupDir "$baseName.sha256"
$manifestFile = Join-Path $backupDir "$baseName.json"

Push-Location $ProjectRoot
try {
  Write-Host "[backup-local] creating verified PostgreSQL dump via Docker..."
  & docker compose exec -T $ComposeService pg_dump `
    -U vandrouka `
    -d vandrouka `
    -Fc `
    --no-owner `
    --no-privileges `
    --exclude-table-data=public.knowledge_chunks `
    -f $containerDump
  $dumpExit = $LASTEXITCODE
  if ($dumpExit -ne 0) { throw "pg_dump failed with exit code $dumpExit" }

  # Capture the full output first. Piping pg_restore directly into Select-Object -First
  # closes the pipe early on Windows and can make a successful pg_restore exit as -1.
  $restoreList = @(& docker compose exec -T $ComposeService pg_restore --list $containerDump 2>&1)
  $restoreExit = $LASTEXITCODE
  if ($restoreExit -ne 0) {
    $restoreList | Select-Object -Last 20 | Out-Host
    throw "pg_restore --list failed with exit code $restoreExit"
  }
  $restoreList | Select-Object -First 8 | Out-Host

  & docker compose cp "${ComposeService}:$containerDump" $localDump | Out-Host
  $copyExit = $LASTEXITCODE
  if ($copyExit -ne 0) { throw "docker compose cp failed with exit code $copyExit" }
} finally {
  & docker compose exec -T $ComposeService rm -f $containerDump 2>$null | Out-Null
  Pop-Location
}

if (-not (Test-Path -LiteralPath $localDump)) { throw "Backup file was not copied to $localDump" }
$info = Get-Item -LiteralPath $localDump
if ($info.Length -le 0) { throw "Backup file is empty: $localDump" }

$sha = (Get-FileHash -LiteralPath $localDump -Algorithm SHA256).Hash.ToLowerInvariant()
"$sha  $($info.Name)" | Set-Content -LiteralPath $checksumFile -Encoding ascii

$manifest = [ordered]@{
  createdAt = (Get-Date).ToUniversalTime().ToString("o")
  database = "vandrouka"
  format = "postgres-custom"
  dumpFile = $info.Name
  bytes = $info.Length
  sha256 = $sha
  retentionDays = $RetentionDays
  excludedTableData = @("public.knowledge_chunks")
  includesSchemas = "all schemas in database (including public and cms)"
  verification = "pg_restore --list passed inside Docker"
}
$manifest | ConvertTo-Json -Depth 5 | Set-Content -LiteralPath $manifestFile -Encoding utf8

$cutoff = (Get-Date).AddDays(-$RetentionDays)
Get-ChildItem -LiteralPath $backupDir -File -ErrorAction SilentlyContinue |
  Where-Object { $_.Name -match '^vandrouka_\d{8}T\d{6}Z\.(dump|sha256|json)$' -and $_.LastWriteTime -lt $cutoff } |
  Remove-Item -Force

Write-Host "[backup-local] OK $localDump ($($info.Length) bytes, sha256=$sha)"
Write-Host "[backup-local] RAG table data is excluded; public + cms schemas are included."
