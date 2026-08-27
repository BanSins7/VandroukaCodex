# V5 — производительность public API

Диагностика на 50 VU показала: health p95 ~3 ms, site-content/events p95 ~2.2 s, catalog p95 ~8.9 s. Ошибок/5xx не было. Это указывает на насыщение общего PostgreSQL pool тяжёлым catalog read-path.

Исправления:
- bounded in-memory TTL cache + single-flight для одинаковых параллельных запросов;
- catalog cache по URL запроса, включая ids mode;
- короткий server-side cache для public CMS site-content/events;
- migration 054 с partial indexes по rounded coordinates/city/sort для public catalog;
- TTL настраивается через env;
- диагностический k6-тест включён в overlay.

После наложения:
1. `cd C:\vandrouka\server`
2. `npm run type-check`
3. `npm run migrate`
4. `npm run build`
5. перезапустить backend (`npm start`)
6. `cd C:\vandrouka`
7. `node .\qa\verify-public-read-performance-v5.mjs`
8. повторить `k6 run .\qa\load\k6-public-api-diagnostic.js` с USERS=50.

Не поднимать нагрузку до 100/250/500, пока catalog p95 не станет приемлемым и не исчезнут timeouts.
