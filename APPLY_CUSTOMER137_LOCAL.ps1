$ErrorActionPreference = "Stop"

$repo = "C:\vandrouka"
$server = Join-Path $repo "server"

Set-Location $repo

Write-Host ""
Write-Host "===== START POSTGRES ====="

docker compose up -d postgres

if ($LASTEXITCODE -ne 0) {
    throw "Не удалось запустить PostgreSQL"
}

Write-Host "Жду PostgreSQL..."

$ready = $false

for ($i = 1; $i -le 30; $i++) {

    docker compose exec -T postgres pg_isready -U vandrouka -d vandrouka *> $null

    if ($LASTEXITCODE -eq 0) {
        $ready = $true
        break
    }

    Start-Sleep -Seconds 2
}

if (-not $ready) {
    throw "PostgreSQL не стал ready"
}

Set-Location $server

Write-Host ""
Write-Host "===== MIGRATIONS ====="

npm run migrate

if ($LASTEXITCODE -ne 0) {
    throw "npm run migrate failed"
}

Write-Host ""
Write-Host "===== APPLY 137 CARDS + PHOTOS ====="

npx tsx scripts/applyCustomer137V3.ts

if ($LASTEXITCODE -ne 0) {
    throw "Customer137 apply failed"
}

Write-Host ""
Write-Host "===== REBUILD RAG ====="

npm run rag:index

if ($LASTEXITCODE -ne 0) {
    throw "RAG indexing failed"
}

Write-Host ""
Write-Host "===== VALIDATE ====="

npx tsx scripts/validateCustomer137V3.ts

if ($LASTEXITCODE -ne 0) {
    throw "Validation failed"
}

Write-Host ""
Write-Host "========================================================="
Write-Host " CUSTOMER137 LOCAL RELEASE SUCCESS"
Write-Host "========================================================="
Write-Host "107 public + RAG"
Write-Host "29 draft / no RAG"
Write-Host "1 Sula duplicate merged/archived"
Write-Host "Production NOT touched"
Write-Host "========================================================="