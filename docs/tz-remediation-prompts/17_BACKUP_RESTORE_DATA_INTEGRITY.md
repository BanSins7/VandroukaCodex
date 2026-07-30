# Пакет 17 — backup, restore и целостность данных

## Готовый промпт

Применяй `01_GLOBAL_EXECUTION_CONTRACT.md`. Создай безопасный, локально проверяемый комплект scripts/runbook для ежедневного backup, отдельного хранения 30 дней и регулярного restore drill. В этой задаче не подключаться к production и не настраивать production cron.

## Владение

- `scripts/backup/**` или согласованная ops-директория;
- QA restore/integrity scripts;
- `docs/rollback.md`, deployment/backup runbook;
- test fixtures.

Не хранить дампы в git. Не удалять реальные файлы/volumes.

## Backup scope

Документировать и поддержать:

- PostgreSQL application schemas `public` и `cms`;
- migration metadata;
- uploads/media;
- необходимые конфигурационные templates/checksums, но не secrets в archive;
- manifest: timestamp UTC, app SHA, schema version, tool versions, counts/checksums.

Исключить transient cache/log/node_modules/build.

## Safety

- обязательный `BACKUP_ENVIRONMENT=qa|staging|production` и confirmation policy;
- local task разрешает только qa;
- database name/host guard;
- output path не `/`, home root или repo root;
- `umask`/permissions;
- encrypted-at-rest interface documented; QA may use test key outside git;
- atomic temp → finalized archive;
- checksum verify;
- partial backup marked failed;
- retention deletion только explicit validated backup directory and dry-run default.

## Separate 30-day storage

Сделай provider-neutral adapter/runbook:

- local primary + separate/offsite target interface;
- upload verifies checksum;
- retention >=30 daily restore points;
- immutability/versioning recommendation;
- credentials only external env/secret manager;
- alert if last successful offsite backup too old.

Не загружай реальные данные во внешний сервис в этой задаче.

## Restore drill

Команда:

1. Создает новую изолированную QA DB/schema.
2. Проверяет archive/checksum.
3. Restore DB/uploads в temp QA paths.
4. Запускает migrations forward при необходимости.
5. Запускает integrity assertions.
6. Поднимает API на alternate port и выполняет smoke.
7. Сравнивает manifest counts/checksums с допустимыми преобразованиями.
8. Генерирует report.
9. Не переключает active database.

## Integrity assertions

- orphan/duplicate memberships;
- exactly one organizer;
- max group/legacy exception;
- orphan messages/expenses/route stops/calendar events/refresh tokens;
- duplicate notification/share/invite keys;
- invalid route chronology;
- invalid budget allocation sums;
- catalog foreign coordinates/unpublished leaks;
- missing upload references;
- CMS published revisions;
- schema migration status.

Checks read-only; repair — отдельная explicit команда/задача.

## Failure drills

- corrupt archive;
- wrong key;
- missing uploads;
- partial DB;
- incompatible tool version;
- insufficient disk;
- retention dry run;
- restore target accidentally equals source → hard refusal.

## Acceptance

- Fresh QA backup восстанавливается в отдельную DB.
- API smoke проходит на восстановленной копии.
- Report содержит RPO/RTO фактическое время, counts и failures.
- Retention не может удалить вне validated directory.
- Production setup остается документированным, но не выполненным.

## Проверки

Запусти только на QA:

```bash
npm run qa:env:up
npm run qa:fixtures
npm run qa:backup
npm run qa:backup:verify
npm run qa:restore-drill
npm run qa:integrity
```

И отдельно негативные tests для corrupt archive и source=target guard.

