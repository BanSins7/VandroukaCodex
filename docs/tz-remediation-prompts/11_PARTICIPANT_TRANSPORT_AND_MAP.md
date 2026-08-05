# Пакет 11 — отправления участников, транспорт и карта

## Зависимости

После 09; согласовать shared route/calendar files с 10 и 12.

## Цель

Прочитай `ALESYA_GUARDRAILS.md`. Реализуй per-participant origin/return, transport, verified route legs и различимые линии общей карты.

## Миграция

Зарезервирована `033_participant_transport_routes.sql`.

## Модель

Participant travel plan:

- tripId + membershipId;
- origin/destination/optional transit;
- semantic place label, country/city;
- verified coordinates and source;
- outbound/return datetime;
- mode `car|bus|train|flight|transit|walking` в соответствии с current contract;
- provider offer/source/fetchedAt/expiry;
- estimated duration/distance/cost/currency;
- color key generated accessibly and stably;
- status `draft|confirmed|stale|unavailable`;
- revision.

Не хранить provider availability как вечную истину. Не создавать domestic Belarus flights по умолчанию. Car показывает route/fuel services, не booking.

## Маршрутизация

- Tourist itinerary POI остается внутри Беларуси.
- Foreign origin/return/transit допустим.
- Coordinates только geocoded/provider-confirmed.
- Route line строится из semantic legs.
- Provider timeout → dotted/unavailable state и текстовый маршрут, не fake straight-line distance как подтвержденная дорога.
- Round trip возвращает участника согласно его настройкам.
- All map exports use Yandex and all valid points согласно guardrails.
- Recalculation bounded/debounced and cached.

## Стоимость и расписание

- source, timestamp и estimate label обязательны;
- currency normalized через current utilities;
- stale offers не выглядят bookable;
- action link только если valid executable URL/payload;
- no fake ticket price;
- domestic flight hidden by default;
- пакет только публикует transport cost interface для пакета 12, не переписывает budget ledger.

## Map UI

- stable distinct accessible color per participant; legend name/mode/status;
- existing semantic colors для POI: blue attraction, orange hotel, red restaurant, black origin — не ломать;
- participant lines различаются не только цветом: pattern/width/label для color-blind;
- layer toggles;
- clustering/performance;
- keyboard/text alternative;
- mobile bottom sheet без horizontal overflow;
- missing coordinates показывают actionable validation.

## Permissions/realtime

- member меняет только свой travel plan;
- organizer может просматривать все и при явно определенной политике предлагать/редактировать;
- curator read/advice only;
- outsider none;
- updates transactional, versioned, broadcast;
- removed member plan archived/deleted по retention policy и исчезает с карты.

## Tests

- 1..8 participant plans;
- foreign origin + Belarus POI;
- invalid/foreign POI rejected;
- each member cannot edit another;
- organizer/curator matrix;
- concurrent update `409`;
- provider success/timeout/empty/stale;
- domestic flight hidden;
- car no booking action;
- cost interface emitted;
- line/legend snapshot and accessible differentiation;
- mobile 320px;
- route export all points;
- removed member stops receiving/appearing.

## Focused checks

```bash
cd client
npm run test:alesya
cd ..
npm run qa:api
npm run qa:alesya
npm run qa:providers
npm run qa:e2e -- --grep "participant transport|map"
```
