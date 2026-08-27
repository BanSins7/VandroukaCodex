BELTRIP — frontend diagnostic overlay

Распаковать содержимое архива прямо в C:\vandrouka.
Добавляется qa\load\k6-frontend-diagnostic.js

Запуск на 500 VU:
  cd C:\vandrouka
  $env:APP_URL="http://localhost:3000"
  $env:USERS="500"
  k6 run .\qa\load\k6-frontend-diagnostic.js

Тест отдельно измеряет /, /catalog, /events, /about, /privacy, /terms.
