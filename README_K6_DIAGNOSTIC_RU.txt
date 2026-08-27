BELTRIP — diagnostic overlay

Распаковать содержимое архива прямо в C:\vandrouka с заменой файлов.
Будет добавлен файл:
  qa\load\k6-public-api-diagnostic.js

Запуск:
  cd C:\vandrouka
  $env:BACKEND_URL="http://localhost:4000"
  $env:USERS="50"
  k6 run .\qa\load\k6-public-api-diagnostic.js

Тест создаст qa-public-api-diagnostic.json и отдельно покажет latency для health, site-content, cms-events и catalog.
