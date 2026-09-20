# Run from C:\vandrouka after copying the patch files into the project.
$ErrorActionPreference = "Stop"
$root = (Get-Location).Path
$obsolete = @(
  "client\src\payload\components\AdminNav.tsx",
  "client\src\payload\components\AdminQuickSidebar.tsx"
)
foreach ($relative in $obsolete) {
  $path = Join-Path $root $relative
  if (Test-Path $path) { Remove-Item $path -Force }
}
Write-Host "Old sidebar experiment files removed."
