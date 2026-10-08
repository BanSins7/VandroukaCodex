$ErrorActionPreference = "Stop"

function Replace-ExactOnce {
    param(
        [Parameter(Mandatory=$true)][string]$Text,
        [Parameter(Mandatory=$true)][string]$Old,
        [Parameter(Mandatory=$true)][string]$New,
        [Parameter(Mandatory=$true)][string]$Label
    )

    $first = $Text.IndexOf($Old, [System.StringComparison]::Ordinal)
    if ($first -lt 0) {
        throw "Patch marker not found: $Label"
    }

    $second = $Text.IndexOf(
        $Old,
        $first + $Old.Length,
        [System.StringComparison]::Ordinal
    )

    if ($second -ge 0) {
        throw "Patch marker is ambiguous: $Label"
    }

    return $Text.Substring(0, $first) + $New + $Text.Substring($first + $Old.Length)
}

$root = (Resolve-Path ".").Path
$eventsFile = Join-Path $root "client\src\landing\pages\Events.tsx"
$qaSource = Join-Path $PSScriptRoot "..\qa\verify-events-card-animation.mjs"
$qaTarget = Join-Path $root "qa\verify-events-card-animation.mjs"

if (-not (Test-Path $eventsFile)) {
    throw "Events.tsx not found: $eventsFile"
}

$text = [System.IO.File]::ReadAllText($eventsFile)

if ($text.Contains('data-events-motion-card=""')) {
    Write-Host "EVENTS_MOTION_ANIMATION_ALREADY_APPLIED=YES"
} else {
    if (-not $text.Contains('import { motion, AnimatePresence } from "motion/react";')) {
        throw 'Expected existing motion/react import was not found.'
    }

    $oldStart = @'
{events.length > 0 ? (
                  events.map((event) => (
                    <Link
                      key={event.id}
'@

    $newStart = @'
<AnimatePresence mode="popLayout" initial={false}>
                  {events.map((event) => (
                    <motion.div
                      layout="position"
                      key={event.id}
                      data-events-motion-card=""
                      initial={{ opacity: 0, y: 14, scale: 0.97 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, y: -10, scale: 0.97 }}
                      transition={{
                        layout: {
                          duration: 0.34,
                          ease: [0.22, 1, 0.36, 1],
                        },
                        opacity: { duration: 0.2 },
                        y: {
                          duration: 0.28,
                          ease: [0.22, 1, 0.36, 1],
                        },
                        scale: {
                          duration: 0.28,
                          ease: [0.22, 1, 0.36, 1],
                        },
                      }}
                      className="min-w-0"
                    >
                      <Link
'@

    $text = Replace-ExactOnce `
        -Text $text `
        -Old $oldStart `
        -New $newStart `
        -Label "events map opening"

    $oldEnd = @'
                    </Link>
                  ))
                ) : null}
'@

    $newEnd = @'
                      </Link>
                    </motion.div>
                  ))}
                </AnimatePresence>
'@

    $text = Replace-ExactOnce `
        -Text $text `
        -Old $oldEnd `
        -New $newEnd `
        -Label "events map closing"

    $oldClass = 'className="group relative aspect-square w-full overflow-hidden rounded-3xl bg-neutral-100 transition-transform duration-300 md:hover:-translate-y-2"'
    $newClass = 'className="group relative block aspect-square h-full w-full overflow-hidden rounded-3xl bg-neutral-100 transition-transform duration-300 md:hover:-translate-y-2"'

    $text = Replace-ExactOnce `
        -Text $text `
        -Old $oldClass `
        -New $newClass `
        -Label "event card class"

    [System.IO.File]::WriteAllText(
        $eventsFile,
        $text,
        [System.Text.UTF8Encoding]::new($false)
    )

    Write-Host "EVENTS_MOTION_ANIMATION_APPLIED=YES"
}

# Remove files left behind by the first failed patch attempt.
$obsoleteComponent = Join-Path $root "client\src\landing\components\AnimatedPresenceGrid.tsx"
if (Test-Path $obsoleteComponent) {
    Remove-Item $obsoleteComponent -Force
    Write-Host "REMOVED_OBSOLETE_COMPONENT=YES"
}

Copy-Item $qaSource $qaTarget -Force

Write-Host ""
Write-Host "Changed:"
Write-Host "  client/src/landing/pages/Events.tsx"
Write-Host "  qa/verify-events-card-animation.mjs"
