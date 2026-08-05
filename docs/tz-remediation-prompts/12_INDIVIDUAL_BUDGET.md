# Пакет 12 — индивидуальный и общий бюджет

## Зависимости

После 09; использует transport cost interface из 11, но может реализовываться с typed fixture до merge.

## Цель

Прочитай `ALESYA_GUARDRAILS.md`. Расширь ledger: участник видит свои activity/transport/lodging/food расходы; organizer — per-person breakdown и общий итог. Payment/checkout запрещены.

## Владение

- existing budget tables/routes/sync;
- participant allocation/split calculations;
- budget UI;
- tests and exports contract.

Не создавай billing/subscription/payment transaction. Не возвращай удаленную карточку “Possible expenses”; estimates остаются строками main ledger.

## Модель и расчеты

Каждая строка:

- trip, category, description;
- amount/currency/base BYN normalized amount;
- actual vs estimate;
- paidBy;
- split policy `equal|exact|percentage|individual`;
- splitWith/allocations;
- source activity/transport/lodging/food/manual;
- source freshness for estimate;
- createdBy/updatedBy;
- revision/audit;
- optional settled flag только как ручной учет, не финансовая транзакция.

Инварианты:

- budget range `0..1_000_000 BYN`;
- allocation sums exactly amount after documented rounding;
- percentages total 100;
- removed member policy explicit;
- no negative amount unless explicit refund/manual adjustment model; не имитировать refund processor;
- currency conversion source/date visible;
- zero budget respected;
- estimates not double-counted;
- organizer total equals sum of canonical allocations, not client arithmetic;
- deterministic money representation (minor units/decimal), no float drift.

## UI

- member: “мой бюджет” и доступные shared rows;
- organizer: общий total + expandable per participant/category;
- estimated/actual/source labels;
- editable split modal with validation;
- realtime updates;
- conflict/retry;
- accessibility table/card alternative mobile;
- no purchase/pay/settle button pretending external transfer;
- manual “отмечено как возмещено” only if product-approved and clearly bookkeeping.

## Authorization

- member creates/edits own allowed expenses;
- organizer manages shared plan and allocations;
- member cannot assign payment to another without accepted policy;
- curator read summary only;
- outsider none;
- server calculates and validates all totals.

## Sync

- selected activity and transport/lodging estimates create/update stable linked ledger rows;
- deletion/reorder does not duplicate;
- stale live price marked, not silently changed;
- Alesya budget mutations pass deterministic guards and do not exceed cap;
- one committed mutation → one broadcast/cache invalidation.

## Tests

- equal/exact/percentage/individual split;
- 1 and 8 users;
- decimal/rounding/currency;
- zero and max budget; over-cap rejection;
- estimate → actual without double count;
- linked source update/delete;
- removed member policy;
- role matrix;
- concurrent revision;
- organizer total mathematical invariant;
- reload/two browsers;
- Alesya adversarial budget prompts;
- no action-looking payment UI.

Property-based tests полезны для allocation sums и rounding.

## Focused checks

```bash
cd client
npm run test:alesya
cd ..
npm run qa:api
npm run qa:alesya
npm run qa:e2e -- --grep "budget|expense"
```
