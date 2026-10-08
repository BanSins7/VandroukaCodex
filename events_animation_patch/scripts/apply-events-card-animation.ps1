$ErrorActionPreference = "Stop"

function Replace-First {
    param(
        [Parameter(Mandatory=$true)][string]$Text,
        [Parameter(Mandatory=$true)][string]$Old,
        [Parameter(Mandatory=$true)][string]$New
    )

    $index = $Text.IndexOf($Old, [System.StringComparison]::Ordinal)
    if ($index -lt 0) {
        return $null
    }

    return $Text.Substring(0, $index) + $New + $Text.Substring($index + $Old.Length)
}

$root = (Resolve-Path ".").Path
$eventsFile = Join-Path $root "client\src\landing\pages\Events.tsx"
$componentSource = Join-Path $PSScriptRoot "..\client\src\landing\components\AnimatedPresenceGrid.tsx"
$componentTarget = Join-Path $root "client\src\landing\components\AnimatedPresenceGrid.tsx"
$qaSource = Join-Path $PSScriptRoot "..\qa\verify-events-card-animation.mjs"
$qaTarget = Join-Path $root "qa\verify-events-card-animation.mjs"

if (-not (Test-Path $eventsFile)) {
    throw "Events.tsx not found: $eventsFile"
}

Copy-Item $componentSource $componentTarget -Force
Copy-Item $qaSource $qaTarget -Force

$text = [System.IO.File]::ReadAllText($eventsFile)

$importLine = 'import { AnimatedPresenceGrid } from "../components/AnimatedPresenceGrid";'

if (-not $text.Contains($importLine)) {
    $clientDirective = '"use client";'
    if ($text.Contains($clientDirective)) {
        $replacement = $clientDirective + "`r`n`r`n" + $importLine
        $updated = Replace-First -Text $text -Old $clientDirective -New $replacement
        if ($null -eq $updated) {
            throw "Could not insert AnimatedPresenceGrid import."
        }
        $text = $updated
    } else {
        $text = $importLine + "`r`n" + $text
    }
}

$oldStart = '{events.length > 0 ? events.map((event) => ('
$newStart = @'
{events.length > 0 ? (
                  <AnimatedPresenceGrid>
                    {events.map((event) => (
'@

if (-not $text.Contains($oldStart)) {
    if (-not $text.Contains('<AnimatedPresenceGrid>')) {
        throw "Could not find the event map start marker. Events.tsx layout has changed."
    }
} else {
    $updated = Replace-First -Text $text -Old $oldStart -New $newStart
    if ($null -eq $updated) {
        throw "Could not replace event map start marker."
    }
    $text = $updated

    $startIndex = $text.IndexOf('<AnimatedPresenceGrid>', [System.StringComparison]::Ordinal)
    $closeMarker = ')) : ('
    $closeIndex = $text.IndexOf(
        $closeMarker,
        $startIndex,
        [System.StringComparison]::Ordinal
    )

    if ($closeIndex -lt 0) {
        throw "Could not find the event map closing marker."
    }

    $replacement = @'
))}
                  </AnimatedPresenceGrid>
                ) : (
'@

    $text = $text.Substring(0, $closeIndex) + $replacement + $text.Substring($closeIndex + $closeMarker.Length)
}

[System.IO.File]::WriteAllText(
    $eventsFile,
    $text,
    [System.Text.UTF8Encoding]::new($false)
)

Write-Host "EVENTS_CARD_ANIMATION_APPLIED=YES"
Write-Host "Changed:"
Write-Host "  client/src/landing/pages/Events.tsx"
Write-Host "  client/src/landing/components/AnimatedPresenceGrid.tsx"
Write-Host "  qa/verify-events-card-animation.mjs"
