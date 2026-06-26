# Public Transport Audit

Date: 25 June 2026

## Root causes

1. Browser called `NEXT_PUBLIC_OTP_URL` directly. Production depended on public
   OTP exposure, CORS, HTTPS compatibility, and client environment injection.
2. Code attempted OTP 1.x REST fallback at `/otp/routers/default/plan`.
   OpenTripPlanner 2.8 removed this API, so fallback could never recover.
3. Missing or unreachable OTP silently produced a driving route while route mode
   remained `transit`.
4. OTP setup was Windows-only and hardcoded one Java installation path.
5. Required OTP binaries are excluded from Git, but clone/setup flow did not
   download them.
6. GTFS agencies used `Europe/Berlin`, shifting Belarus schedules.
7. GTFS source dates expired in 2019 and contained duplicate stop IDs.
8. OTP query allowed only one minute of direct walking. Server logs showed
   repeated street-search timeouts for normal Minsk routes.
9. `main` and `deploy` diverged. Several transport fixes existed only on
   `deploy`, while active development branch retained older behavior.

## Implemented architecture

```text
MapView
  -> /api/routing/transit
  -> private OTP_URL
  -> OTP 2.8 Transmodel GraphQL
  -> sanitized Belarus GTFS + OSM graph
```

Gateway validates Belarus coordinates, applies timeouts, hides OTP from browser,
parses route legs, rejects malformed/out-of-country geometry, and reports
configuration, service, and route failures separately.

## Remaining data limitation

Repository GTFS is generated from OpenStreetMap and contains synthetic
frequency-based trips (`[Dummy]` headsigns). Date normalization keeps routing
operational but cannot make schedules authoritative or real-time. Production
accuracy ultimately requires current official GTFS or another licensed timetable
source plus regular graph rebuilds.
