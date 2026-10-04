param(
  [string]$Message = "chore: publish production patch"
)

$ErrorActionPreference = "Stop"
$repo = Split-Path -Parent $PSScriptRoot
Set-Location $repo

$branch = (git branch --show-current).Trim()
if ($branch -ne "deploy") {
  throw "STOP: current branch is '$branch', expected 'deploy'."
}

if (-not (git status --porcelain)) {
  Write-Host "No changes to publish."
  exit 0
}

Write-Host "===== PRODUCTION QA ====="
node qa/run-production-static.mjs
if ($LASTEXITCODE -ne 0) { throw "Production QA failed." }

Write-Host "===== SERVER TYPECHECK / BUILD ====="
npm --prefix server run type-check
if ($LASTEXITCODE -ne 0) { throw "Server type-check failed." }
npm --prefix server run build
if ($LASTEXITCODE -ne 0) { throw "Server build failed." }

Write-Host "===== CLIENT TYPECHECK / BUILD ====="
npm --prefix client run type-check
if ($LASTEXITCODE -ne 0) { throw "Client type-check failed." }
npm --prefix client run build
if ($LASTEXITCODE -ne 0) { throw "Client build failed." }

# Track modifications/deletions to files Git already knows about.
git add -u
if ($LASTEXITCODE -ne 0) { throw "git add -u failed." }

# Add new patch files, while deliberately ignoring known local scratch/output
# directories that have existed in this worktree during development.
$untracked = @(git -c core.quotePath=false ls-files --others --exclude-standard)
foreach ($file in $untracked) {
  $normalized = $file -replace "\\", "/"
  if ($normalized -eq "ROUND3_CHANGES.txt") { continue }
  if ($normalized -eq "photo-work" -or $normalized.StartsWith("photo-work/")) { continue }
  if ($normalized -match '^vandrouka_.*_patch(?:/|$)') { continue }
  if ($normalized -like "*.zip") { continue }
  git add -- "$file"
  if ($LASTEXITCODE -ne 0) { throw "Failed to stage $file" }
}

git diff --cached --check
if ($LASTEXITCODE -ne 0) { throw "git diff --cached --check failed." }

$staged = git diff --cached --name-only
if (-not $staged) {
  throw "Nothing safe was staged. Review git status manually."
}

Write-Host "===== STAGED FILES ====="
$staged | ForEach-Object { Write-Host $_ }

Write-Host "===== COMMIT ====="
git commit -m "$Message"
if ($LASTEXITCODE -ne 0) { throw "Commit failed." }

Write-Host "===== PUSH ====="
git push origin deploy
if ($LASTEXITCODE -ne 0) { throw "Push failed." }

Write-Host ""
Write-Host "Pushed to deploy. GitHub Actions now verifies and deploys automatically."
Write-Host "If production deployment fails after the switch begins, the VPS runner restores the previous database + PM2 release automatically."
