# Пакет 03 — изолированная локальная QA-среда

Статус: **COMPLETED** в `bc8ee5e`. Не реализовывать повторно; использовать как regression contract.

## Контракт

- Loopback-only PostgreSQL QA database с QA-specific name/user/volume и pre-connect production-like URL refusal.
- Идемпотентные migrations/fixtures; semantic aliases вместо случайных UUID в assertions.
- Express, Next и landing с readiness; deterministic SMTP/push/OpenRouter/geocoder fakes; два WebSocket clients без arbitrary sleep.
- Real provider credentials очищаются в QA child processes; secrets/PII не попадают в artifacts.
- `qa/artifacts/<suite>-<UTC>/` содержит sanitized summary, git/environment/skip metadata; HAR/trace ZIP тоже сканируются.
- Normal shutdown сохраняет volume; destructive cleanup требует `--destroy-data`.
- QA-only seams не меняют development/production behavior.

## Regression

```bash
npm run qa:env:test
npm run qa:env:up
npm run qa:env:status
npm run qa:fixtures
npm run qa:static
npm run qa:api
npm run qa:e2e
npm run qa:smoke
npm run qa:artifacts:check
npm run qa:env:down
```

Дополнительно проверь hard refusal для production-like URL без использования реального адреса/credential.
