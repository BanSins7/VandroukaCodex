param([string]$ProjectRoot = $PSScriptRoot)

$ErrorActionPreference = "Stop"
$ProjectRoot = (Resolve-Path -LiteralPath $ProjectRoot).Path
$required = Join-Path $ProjectRoot "client\package.json"
if (-not (Test-Path -LiteralPath $required)) {
  throw "Project root is incorrect: client\package.json not found under $ProjectRoot"
}

$deletePaths = @(
  "client\src\app\api\pages\[slug]\route.ts",
  "client\src\payload\components\Security.tsx",
  "client\src\payload\collections\Participants.ts",
  "client\src\payload\collections\Championships.ts",
  "client\src\payload\collections\JuryMembers.ts",
  "client\src\payload\collections\Opportunities.ts",
  "client\src\payload\collections\FaqItems.ts",
  "client\src\app\api\admin\2fa",
  "client\src\lib\adminTwoFactorCookie.ts",
  "client\src\lib\server\totp.ts"
)

foreach ($relative in $deletePaths) {
  $target = Join-Path $ProjectRoot $relative
  if (Test-Path -LiteralPath $target) {
    Remove-Item -LiteralPath $target -Recurse -Force
    Write-Host "[full-fix] removed $relative"
  }
}

$checks = @(
  "client\src\app\api\cms\pages\[slug]\route.ts",
  "client\src\middleware.ts",
  "server\scripts\backupDatabase.ts",
  "server\migrations\053_cms_hardening_audit.sql",
  "ops\systemd\vandrouka-db-backup.timer",
  "scripts\backup-local-db.ps1"
)
foreach ($relative in $checks) {
  if (-not (Test-Path -LiteralPath (Join-Path $ProjectRoot $relative))) {
    throw "Full-fix file missing after overlay: $relative"
  }
}

$forbidden2fa = @(
  "client\src\app\api\admin\2fa",
  "client\src\lib\adminTwoFactorCookie.ts",
  "client\src\lib\server\totp.ts"
)
foreach ($relative in $forbidden2fa) {
  if (Test-Path -LiteralPath (Join-Path $ProjectRoot $relative)) {
    throw "2FA artifact must be absent: $relative"
  }
}

Write-Host "[full-fix] deletion/sanity step OK. 2FA is removed. Continue with backup, server migrate, client type-check/build."
