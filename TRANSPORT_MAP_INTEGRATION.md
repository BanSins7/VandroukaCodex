# Transport Step — Yandex Maps Integration Handoff

## What changed

Step 8 (Transport) of the onboarding flow replaced the text-only segment list with an interactive Yandex Maps widget plus a readonly destinations panel.

### Layout

```
┌─────────────────────────────────┬──────────────────┐
│  YandexTransportMap (70%)       │ TransportDestinationsPanel (30%) │
│  - interactive JS API map        │ - numbered stops                  │
│  - multiRoute (auto/masstransit) │ - "+ food stop here" dashed hints  │
│  - falls back to iframe on fail  │ - "+ lodging near" dashed hints    │
└─────────────────────────────────┴──────────────────┘
[totals card unchanged]
[Modal unchanged — still opens from segments machinery]
```

Mobile (`max-width: $bp-md`): single column, map on top (min-height 320px), panel below.

## Files

| File | Purpose |
|---|---|
| `client/src/onboarding/TransportStep.tsx` | Replaced `.recommendations` JSX (segment cards) with `.transportMain` grid (map + panel). Added `yandexRoutingMode()` + `mapStops` memo. |
| `client/src/onboarding/TransportStep.module.scss` | Added `.transportMain`, `.mapSide`, `.destinationsSide`. Kept legacy `.recommendations`/`.segmentCard` classes (still used by Modal internals + friend's WIP). Added `bp-md` collapse to single column. |
| `client/src/components/trip-workspace/YandexTransportMap.tsx` | Yandex Maps JS API v2.1 wrapper. Dynamic `<script>` injection, `ymaps.route()` multiRoute, `mapStateAutoApply: true` for auto-fit. 10s timeout → iframe fallback via `buildYandexMapsDirectionsUrl`. |
| `client/src/components/trip-workspace/YandexTransportMap.module.scss` | Map container styles. |
| `client/src/components/trip-workspace/TransportDestinationsPanel.tsx` | Readonly numbered stops list with dashed `+` suggestion rows for food/lodging. Static hints only — no click handler. Alesya will wire these to suggestions later. |
| `client/src/components/trip-workspace/TransportDestinationsPanel.module.scss` | Panel styles. |
| `client/src/lib/yandexMapsRoute.ts` | Fixed `rtext` param order: was `lng,lat` (sent routes to Arabia/Africa), now correct `lat,lng`. |
| `client/.env.local` + `client/.env.example` | Added `NEXT_PUBLIC_YANDEX_MAPS_API_KEY`. |

## What was NOT touched (Alesya's territory)

All transport calculation logic in `TransportStep.tsx` is untouched:

- `makeSegmentSources` (lines 91-141)
- `buildSegment` (lines 152+)
- `resolveTransportSegmentAction` / `fetchTransportSegmentSchedule`
- `actionModeForSegment` / `mixedModeForIndex`
- `mergedSegments` useMemo (line 422)
- `sameCityCollapse` useMemo (line 454)
- `totals` useMemo (line 284)
- `scheduleByKey` / `fetchedKeysRef` / `pendingSegment` state
- `showSameCityDetail` / `setShowSameCityDetail` state (still computed, no longer read in render — friend's responsiblity to either re-wire or remove)
- `TransportSegment` / `TransportSegmentAction` / `TransportScheduleOption` types

## What is currently dead in the render

The render previously mapped over `mergedSegments` to render segment cards with action buttons (schedule, links, etc). That block is gone — replaced by map + panel.

Still referenced in render: `mergedSegments.length > 0` (as the gate for showing map vs empty state), `totals`, `pendingSegment` (Modal).

**No longer read in render (but still computed):**
- `sameCityCollapse`
- `showSameCityDetail` / `setShowSameCityDetail`

Friend can decide: re-wire these into the new layout (e.g., put schedule action buttons back in the destinations panel) or remove them.

## How Alesya should re-wire the segment action buttons

The old UI let users click a segment card → open Modal → see schedule options / external links. The new destinations panel is currently readonly.

To restore that interactivity, Alesya should:

1. Add an `onSegmentClick?(segment: TransportSegment) => void` prop to `TransportDestinationsPanel`.
2. In `TransportStep.tsx`, pass `setPendingSegment` as that handler (the Modal already consumes `pendingSegment`).
3. In the panel, attach the click to the stop row or a small action button — matching the previous UX where each segment had an `ExternalLink` action button.

## Routing mode mapping

`yandexRoutingMode(preferred: PreferredTransport)` lives at top of `TransportStep.tsx`:

- `car` → `auto`
- `train` / `bus` → `masstransit`
- `mixed` → `auto` (default; segments alternate train/taxi but the map shows an overview route)

If Alesya wants per-segment routing mode on the map (currently single mode for whole route), she can map `segments[i].mode` instead — but `YandexTransportMap` currently takes one `routingMode` for the whole multiRoute. Per-segment would require splitting into multiple routes.

## Map stops data flow

`mapStops` (useMemo in TransportStep, line ~294) derives from:
1. `departureLocation.lat/lng` → first stop, name = `departureLocation.city || label`
2. `routeStops[].placeId` → lookup in `catalogById` → `place.coordinates: [lat, lng]` → stop, name = `catalogDisplayName(place, locale)`

Stops with missing coordinates are skipped. If departure has no coords, it's skipped too (Yandex route still works with ≥2 valid stops).

## Yandex Maps API key

- Env var: `NEXT_PUBLIC_YANDEX_MAPS_API_KEY` (auto-exposed to browser by Next.js).
- Value: `285efb6d-3ea0-41ba-9413-6ced73aaffb8` (same as `YANDEX_RASP_API_KEY`).
- Loaded by `YandexTransportMap` dynamic script injection: `https://api-maps.yandex.ru/2.1/?apikey=...&lang=ru_RU`.

## Fallback behavior (multi-stage)

1. **API не вантажиться**: 10s timeout → fallback card "Open in Yandex Maps" (opens `buildYandexMapsDirectionsUrl` in new tab — Yandex blocks iframe embed via `X-Frame-Options: DENY`).
2. **`ymaps.route()` rejects with preferred routingMode**: silent retry with `routingMode: "auto"` (car). Yandex masstransit fails with `{}` (empty error) for arbitrary rural POIs in Belarus — auto route is universally available.
3. **`auto` retry also rejects**: fallback card.

If the preferred mode resolves successfully, no fallback card shows.
If a later route build succeeds after fallback, `useIframe` resets to false (recovery).

## Routing mode caveat

`yandexRoutingMode()` in `TransportStep.tsx` maps `train`/`bus` → `"masstransit"`. Yandex's masstransit multiroute rejects for many rural Belarus POIs (`{}` empty error). Currently we retry with `"auto"`. If a UX oracle wants to always show car routes for visual consistency (matches our map's spatial context purpose), revert `yandexRoutingMode` to always return `"auto"` — the transport-mode-specific deep links (Yandex.Rasp / bus schedules) are already presented separately via the segment modal that Alesya will re-wire into the destinations panel.

## Verification

- `npx tsc --noEmit` — passes
- `npm run check:i18n` — passes (no hardcoded Cyrillic, dictionaries complete)

## Next steps for Alesya

1. Decide what to do with now-unused `sameCityCollapse` / `showSameCityDetail` (re-wire or remove).
2. Re-wire segment action buttons (schedule, external links) — either back into panel, or as a new "segments" section below the map. Modal + `pendingSegment` plumbing is already in place.
3. Wire the `+` suggestion rows in `TransportDestinationsPanel` to actual suggestion logic (currently static dashed hint rows).
4. Consider per-segment routing mode on the map if needed.
