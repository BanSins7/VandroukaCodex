BELTRIP QA500 — WebSocket compatibility fix v2

Распаковать архив прямо в C:\vandrouka с заменой файла.

Меняется только QA-набор:
  qa\load\k6-platform-500.js
  qa\load\k6-ws-smoke.js

Причина:
legacy k6/ws Socket поддерживает setInterval/setTimeout, но не имеет метода
socket.clearInterval(). Предыдущий тест падал внутри тестового скрипта при
закрытии WebSocket, а не внутри приложения.

Дополнительно:
- нормальный client-initiated close 'websocket: close sent' не считается ошибкой;
- handshake != 101 явно учитывается как functional_failure;
- BOM/single-object compatibility для AUTH_USERS_FILE сохранена.

Быстрый smoke:
  cd C:\vandrouka
  $env:BACKEND_URL="http://localhost:4000"
  $env:AUTH_USERS_FILE=".\qa\load\auth-users.local.json"
  k6 run .\qa\load\k6-ws-smoke.js

После PASS повторить основной 100/20 тест.
