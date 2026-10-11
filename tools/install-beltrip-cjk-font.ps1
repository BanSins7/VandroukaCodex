param(
  [Parameter(Mandatory=$true)][string]$FontFile,
  [string]$ProjectRoot = 'C:\vandrouka'
)
Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
if (-not (Test-Path -LiteralPath $FontFile -PathType Leaf)) { throw "Font not found: $FontFile" }
$source = (Resolve-Path -LiteralPath $FontFile).Path
$data = [IO.File]::ReadAllBytes($source)
if ($data.Length -lt 1024 -or $data.Length -gt 41943040) { throw 'Expected a TrueType .ttf file (1KB–40MB)' }
if (-not ($data[0] -eq 0 -and $data[1] -eq 1 -and $data[2] -eq 0 -and $data[3] -eq 0)) {
  throw 'This file is not a standalone TrueType font. TTC/OTF/WOFF are not supported.'
}
Write-Host 'Confirm this font is licensed for PDF embedding and covers Simplified Chinese.'
$confirm = Read-Host 'Type INSTALL if you have checked the font license and glyph coverage'
if ($confirm -ne 'INSTALL') { Write-Host 'Cancelled.'; exit 1 }
$targetDir = Join-Path $ProjectRoot 'client\public\fonts'
New-Item -ItemType Directory -Path $targetDir -Force | Out-Null
$target = Join-Path $targetDir 'beltrip-cjk-regular.ttf'
Copy-Item -LiteralPath $source -Destination $target -Force
Write-Host "Installed local CJK font: $target"
Write-Host 'The font is not included in the localization ZIP. Do not commit it without license approval.'
