# BELTRIP / Vandrouka — V4 Core Runtime Fix + QA500

Этот overlay накладывается **поверх уже установленного V3** (`CMS_UX_CATALOG_FILTERS_V3`).
2FA не добавляется и не восстанавливается. Новых SQL/Payload migrations в V4 нет.

## Исправленные подтвержденные дефекты

1. Production больше не может случайно создать/сбросить developer account с известным паролем. Dev seed выключен по умолчанию и требует явного `ENABLE_DEV_USER_SEED=true` вне production.
2. Production отказывается стартовать с `EMAIL_VERIFICATION_TEMPORARY_BYPASS=true` или dev-user seed.
3. SQL migration transaction теперь действительно выполняется на одном PostgreSQL connection; добавлен advisory lock от параллельного запуска двух миграторов.
4. Параметры PostgreSQL pool вынесены в env (`DB_POOL_MAX`, idle/connect timeout).
5. WebSocket: ограничен payload 64 KiB; DB ошибка при upgrade корректно закрывает соединение; idle membership recheck по умолчанию 30 s вместо 5 s; координаты location-share проверяются по диапазону.
6. PATCH поездки теперь позволяет реально очистить `startDate/endDate` значением `null`.
7. Задачу можно снять с исполнителя; назначить задачу пользователю, который не участвует в поездке, нельзя.
8. Голосования и реакции чата защищены `SELECT ... FOR UPDATE` от lost-update при параллельных действиях.
9. Подтвержденная бронь при изменении суммы/валюты/категории/названия повторно синхронизирует budget mirror; confirmed -> pending/cancelled удаляет старый расход. Создание confirmed booking теперь также отправляет `booking_updated`.
10. DELETE друга использует реальное количество удаленных строк и корректно возвращает 404.
11. Смена email: строгая server-side email validation, проверка конфликта, сброс `is_verified`, удаление старых verification challenges; клиент сразу показывает новый verification state.
12. Forgot-password и OAuth email lookup case-insensitive; reset/change password требуют минимум 8 символов.
13. Avatar upload больше не доверяет MIME/расширению: байты декодируются Sharp и переписываются как ограниченный WebP; предыдущий локальный avatar удаляется. Клиент один раз повторяет upload после refresh token.
14. Public CMS URL sanitizer блокирует protocol-relative `//host`.
15. Deploy webhook больше не вставляет `ref` в shell command; stdout/stderr действительно записываются в deploy log.
16. Production 500 не возвращает пользователю внутренний `Error.message`.
17. Next `/api/auth/session` сначала использует живой access cookie, coalesces одновременный refresh и не стирает cookies при временном backend 5xx/network failure.
18. Старый dev login отключен по умолчанию и требует `NEXT_PUBLIC_ENABLE_DEV_AUTH=true` + явные dev credentials.
19. Редактор транспорта участников реально подключен к authenticated route screen.
20. Для authenticated/group route убран ложный общий origin из onboarding: индивидуальный путь до поездки хранится в participant transport plan.

## Regression QA

Из корня проекта:

```powershell
npm run qa:core-runtime-v4
node qa/verify-transport-rework.mjs
node qa/verify-cms-hardening-backup.mjs
```

Перед запуском приложения после overlay:

```powershell
cd C:\vandrouka\server
npm run type-check

cd C:\vandrouka\client
Remove-Item .next -Recurse -Force -ErrorAction SilentlyContinue
npm run type-check
npm run build
```

## QA500 — основной тест k6

Тест намеренно read-heavy: он не создает 500 реальных аккаунтов, не отправляет почту и не портит данные. Он моделирует параллельную навигацию по страницам и API. При передаче токенов добавляются authenticated reads, а при `WS_USERS > 0` — реальные WebSocket connections.

### Локально, 500 VU

Сначала должны работать client :3000 и server :4000.

```powershell
cd C:\vandrouka
powershell -ExecutionPolicy Bypass -File .\qa\load\run-500-users.ps1 `
  -AppUrl "http://127.0.0.1:3000" `
  -BackendUrl "http://127.0.0.1:4000" `
  -Users 500
```

Сценарий сам разгоняет нагрузку 5% -> 20% -> 50% -> 100%, держит 500 VU 5 минут и плавно снижает нагрузку.

### Authenticated traffic

Можно передать один тестовый access token:

```powershell
powershell -ExecutionPolicy Bypass -File .\qa\load\run-500-users.ps1 `
  -Users 500 `
  -AuthToken "<ACCESS_TOKEN>"
```

Качественнее — передать `AUTH_USERS_FILE` с несколькими/многими реальными тестовыми токенами. Формат есть в `qa/load/auth-users.example.json`.

### WebSocket

Например 400 HTTP VU + 100 WebSocket VU:

```powershell
powershell -ExecutionPolicy Bypass -File .\qa\load\run-500-users.ps1 `
  -Users 500 `
  -WsUsers 100 `
  -AuthUsersFile ".\qa\load\auth-users.local.json"
```

Для одного тестового пользователя можно также передать `-AuthToken` и `-AuthTripId`; это хорошо проверяет 100/500 одновременных socket connections, но не заменяет тест с разными пользователями.

### VPS

В одном SSH окне:

```bash
cd /var/www/vandrouka
INTERVAL=2 bash qa/load/watch-vps.sh
```

Во втором:

```bash
cd /var/www/vandrouka
APP_URL=https://beltripplanner.com \
BACKEND_URL=https://beltripplanner.com \
MAX_USERS=500 \
bash qa/load/run-500-users.sh
```

Если backend доступен на отдельном origin, укажите его в `BACKEND_URL`.

## Release thresholds QA500

- checks > 99%
- HTTP failures < 1%
- server 5xx < 0.5%
- общий p95 < 2 s
- общий p99 < 5 s
- frontend p95 < 2.5 s
- public API p95 < 1.5 s
- authenticated API p95 < 2 s
- WebSocket connect p95 < 2 s

k6 сохраняет полный результат в `qa500-summary.json`.

## Node fallback

Если k6 пока не установлен:

```powershell
$env:APP_URL="http://127.0.0.1:3000"
$env:BACKEND_URL="http://127.0.0.1:4000"
$env:MAX_USERS="500"
$env:DURATION_SECONDS="120"
node .\qa\load\node-load-500.mjs
```

Этот вариант проверяет HTTP concurrency и пишет `qa500-node-summary.json`, но для финального VPS capacity test используйте k6.

## Важно для интерпретации 500-user теста

Если тест запускается **с того же ноутбука**, где работают Next/Express/PostgreSQL Docker, он измеряет одновременно и приложение, и ограничения самого ноутбука. Для оценки VPS лучше запускать k6 с другой машины/VM, чтобы генератор нагрузки не конкурировал за CPU/RAM с сервером.
