# Пакет 03 — изолированная локальная QA-среда

## Готовый промпт

Применяй `01_GLOBAL_EXECUTION_CONTRACT.md`. Создай воспроизводимую локальную QA-среду, на которой все последующие пакеты смогут безопасно запускать API, E2E, realtime, миграции, load и restore tests без production-данных.

## Владение

Разрешенная область:

- `qa/**`;
- новые test helpers/fixtures;
- root QA scripts в `package.json`;
- локальные Docker Compose override/QA-файлы без секретов;
- `.env.example` только для документирования новых QA-переменных;
- `docs/**` и required contract updates.

Не менять продуктовый UI/бизнес-логику, кроме минимальных test seams, согласованных отдельным коммитом.

## Требуемый результат

### 1. Один стартовый сценарий

Добавь команду/скрипт, который:

1. Проверяет Node/npm/Docker/PostgreSQL prerequisites.
2. Поднимает отдельную БД с именем, явно содержащим `qa`, и отдельными credentials.
3. Отказывается работать, если host/name похожи на production.
4. Применяет все миграции с пустой схемы.
5. Создает deterministic fixtures.
6. Запускает Express и Next на локальных портах.
7. Проверяет health/readiness.
8. Печатает только безопасные URL и test account aliases, без паролей в логах.

Повторный запуск должен быть идемпотентным. Stop/cleanup не должен удалять volumes без отдельного явного флага.

### 2. Фикстуры

Создай минимум:

- anonymous browser;
- organizer A и organizer B;
- member;
- outsider;
- curator;
- Payload admin with TOTP test secret injected at runtime;
- verified/unverified/locked users;
- personal trip и group trip;
- trip на несколько дней;
- Belarus POI в разных категориях;
- foreign departure/transit без foreign tourist POI;
- route/calendar/budget/chat rows;
- expired and active invite;
- invalid/stale share token;
- notification due at 24h/1h;
- supplier/event draft/submitted records после появления соответствующих таблиц.

Fixtures должны иметь стабильные semantic aliases, а не зависеть от случайных UUID в assertions.

### 3. Test transports/providers

- Email: локальный mail sink или in-memory fake, позволяющий проверить recipient, subject key и ссылку без отправки.
- Push: fake adapter с delivery log.
- OpenRouter/live services: deterministic contract fake для большинства тестов; отдельный opt-in provider smoke без секретов в артефактах.
- Maps/geocoding: recorded contract fixture с беларуско-валидными координатами.
- WebSocket: два клиента и helper ожидания broadcast без arbitrary sleep.

### 4. Команды

Добавь понятные scripts:

- `qa:env:up`;
- `qa:env:status`;
- `qa:env:down`;
- `qa:fixtures`;
- `qa:smoke`;
- `qa:artifacts:check`.

Имена можно адаптировать под текущую архитектуру, но README обязан давать одну копируемую последовательность.

### 5. Артефакты

Стандартизируй `qa/artifacts/<suite>-<UTC>/`:

- `summary.json`;
- `summary.md`;
- screenshots/traces только при failure или явном режиме;
- server/client sanitized logs;
- seed manifest;
- git SHA;
- environment versions;
- список skipped с причиной.

Добавь проверку, которая падает при token/password/cookie/private email в artifacts.

## Acceptance

- С чистой машины после install команда поднимает среду без ручного SQL.
- Миграции проходят на пустой БД.
- Повторный старт не создает дубликаты.
- API и E2E используют только QA URL.
- Попытка передать production-like database URL завершается до подключения.
- Два browser contexts видят WebSocket sync.
- Mail/push fake фиксирует ожидаемые сообщения.
- Cleanup сохраняет данные по умолчанию; destructive cleanup требует явного флага.
- Никакой tracked `.env` с секретом.

## Тестовый шлюз

```bash
npm run qa:env:up
npm run qa:env:status
npm run qa:fixtures
npm run qa:static
npm run qa:api
npm run qa:e2e
npm run qa:artifacts:check
npm run qa:env:down
```

Дополнительно проверь отказ с заведомо production-like URL, но не используй реальный адрес/credential.

