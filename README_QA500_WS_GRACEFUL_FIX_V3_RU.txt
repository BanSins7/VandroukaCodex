BELTRIP QA500 — WebSocket graceful shutdown fix V3

Распаковать прямо в C:\vandrouka с заменой файла.

Меняется только QA-файл:
  qa\load\k6-platform-500.js

Что исправлено:
- gracefulRampDown для ws_users теперь автоматически больше WS_HOLD_SECONDS;
- gracefulStop также увеличен;
- при стандартном WS_HOLD_SECONDS=60s k6 получает 75s на ramp-down и 90s на финальное завершение;
- это убирает ложные interrupted iterations на снижении VU;
- все предыдущие Windows BOM и legacy k6/ws compatibility fixes сохранены.

Код приложения, backend, frontend и БД не меняются.
