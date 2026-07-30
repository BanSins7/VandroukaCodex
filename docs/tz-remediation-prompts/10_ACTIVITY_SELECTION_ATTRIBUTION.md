# Пакет 10 — выбор активностей и сохранение авторства

## Зависимость

Выполнять после пакета 09.

## Готовый промпт

Применяй `01_GLOBAL_EXECUTION_CONTRACT.md` и `ALESYA_GUARDRAILS.md`. Сделай совместный выбор мест/активностей атомарным и сохраняющим авторство. Текущий destructive PUT, удаляющий и вставляющий все строки с текущим `added_by`, должен быть заменен безопасной mutation-моделью.

## Миграция

Зарезервирована `032_activity_attribution.sql`.

## Данные

Для selected activity/location:

- stable selection ID;
- trip ID;
- catalog/place identity;
- addedBy and addedAt immutable;
- updatedBy/updatedAt;
- optional assigned participants;
- status/order/day/time;
- source `manual|onboarding|alesya|import`;
- version/revision for optimistic concurrency;
- removedAt/removedBy либо audit event по принятой модели.

Legacy rows backfill:

- сохранять известный `added_by`;
- unknown не приписывать текущему редактору; использовать явный system/unknown marker, совместимый с FK;
- не создавать duplicates.

## API

Предпочтительно explicit commands:

- add one;
- update allowed fields;
- reorder bounded batch;
- remove one;
- list with attribution.

Если bulk endpoint сохраняется для compatibility, он должен diff existing rows, а не delete-all/reinsert.

Инварианты:

- organizer/member permissions по matrix;
- curator write только если разрешено пакетом 09;
- catalog identity и Belarus scope validated;
- duplicate selection blocked;
- optimistic revision conflict → `409`, UI refresh/merge;
- route/calendar regeneration только после committed change;
- server transaction и один coherent broadcast;
- Alesya mutation проходит те же guards и сохраняет AI/system source, не маскируется под человека.

## UI

- «Добавил: имя» и timestamp в detail/activity list;
- изменения видны в двух браузерах;
- filter/group by participant при необходимости ТЗ;
- remove confirmation показывает downstream route/calendar impact;
- conflict state предлагает reload, не теряет новый пользовательский ввод;
- user deletion/anonymization policy не ломает историю.

## Tests

- add by organizer/member preserves authors;
- editing/reorder by B does not replace addedBy A;
- remove audit attribution;
- legacy bulk client compatibility;
- concurrent reorder/update conflict;
- duplicate add;
- outsider forbidden;
- curator boundary;
- Alesya add source/author;
- route/calendar sync exactly once;
- no orphan/duplicate selections;
- reload and second browser persistence.

## Acceptance

- Любой выбранный объект имеет корректного автора либо честный legacy marker.
- Ни одна обычная правка не переписывает историю авторства.
- Bulk update не удаляет/пересоздает неизмененные rows.
- Realtime и downstream route/calendar согласованы.
- Regression onboarding step 7 и existing trip locations зеленый.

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
npm run qa:e2e -- --grep "activity|location attribution"
```

