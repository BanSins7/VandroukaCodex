# Пакет 04 — публичный гостевой планировщик

Статус: **COMPLETED** в `15fbf4a`. Не реализовывать повторно; использовать как regression contract.

## Контракт

- Localized anonymous `/planner`; authenticated confirmation only on `/planner/import`.
- Fields: departure, Belarus destination/region, valid dates, travelers `1..8`, budget `0..1_000_000 BYN`, interests, максимум 5 canonical Belarus POI.
- Foreign departure допустим только как transit; POI server-side revalidated by ID, bounds and published catalog fields.
- Preview не создаёт user/trip/membership/route/budget rows. Session recovery — только device `sessionStorage`.
- Metrics only from configured OSRM response. Geocoding/routing failure returns textual itinerary with null geometry/distance/duration, never fake line/data.
- Save uses expiring HMAC-signed draft; auth redirect allowlisted; import requires explicit confirmation.
- Draft UUID + transaction advisory lock makes retry/concurrent import create at most one trip.
- Tampered/expired/oversized drafts rejected; public facade bounded/rate-limited and exposes no internal/RAG fields.
- Onboarding, Alesya mutations, booking and budget ledger unchanged.

## Regression

```bash
cd client
npm run test:guest-planner
cd ../server
npm run test:guest-planner
cd ..
npm run qa:e2e -- --grep "guest planner"
```

Cover 1/5/6 POI, foreign departure vs foreign POI, zero/max/invalid budget, provider failure, DB zero rows before import, tamper/expiry and concurrent confirmation.
