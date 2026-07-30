# Пакет 12 — индивидуальный и общий бюджет

## Зависимости

После 09; использует transport cost interface из 11, но может реализовываться с typed fixture до merge.

## Готовый промпт

Применяй `01_GLOBAL_EXECUTION_CONTRACT.md` и `ALESYA_GUARDRAILS.md`. Расширь существующий ledger: каждый участник видит собственные расходы на активности, транспорт, проживание и питание; organizer видит per-person breakdown и общий итог. Не добавляй оплату/checkout.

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

## Acceptance

- Для каждой строки можно объяснить, чей это расход и почему.
- Сумма per-person всегда равна общему каноническому итогу.
- UI/exports используют server-calculated values.
- Нет фиктивной финансовой операции.
- Existing budget main ledger layout invariant сохранен.

## Проверки

```bash
cd client
npm run type-check
npm run check:i18n
npm run test:alesya
npm run build
cd ../server
npm run type-check
npm run build
cd ..
npm run qa:static
npm run qa:api
npm run qa:alesya
npm run qa:e2e -- --grep "budget|expense"
```

