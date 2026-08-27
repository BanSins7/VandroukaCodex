# V6 — Frontend metadata performance fix

Причина, подтверждённая frontend diagnostic на 500 VU: `/about`, `/privacy`, `/terms` — единственные проверенные страницы из группы, которые используют `createCmsRequestPageMetadata`. До V6 этот путь на КАЖДЫЙ SSR-запрос делал Payload/PostgreSQL запросы к site-settings, site-texts, site-media и pages. При 500 VU это создаёт stampede и тормозит Next.js, хотя backend public API после V5 остаётся быстрым.

## Что изменено
- bounded in-process TTL cache для SEO/CMS metadata в Next.js server process;
- single-flight: сотни одновременных cache miss объединяются в один loader;
- site settings + все published site-texts + OG media читаются одним snapshot на locale;
- page SEO кэшируется отдельно по locale+slug;
- TTL настраивается `CMS_SEO_CACHE_TTL_MS`, default 30000 ms;
- максимум 64 cache entries;
- при ошибке Payload остаётся прежний built-in fallback.

CMS body/blocks не кэшируются этим изменением: они по-прежнему загружаются клиентским `/api/cms/pages/:slug`, поэтому V6 касается только server-side metadata path.

## Применение
Распаковать архив прямо в `C:\vandrouka` с заменой файлов. Новых DB migrations нет.

Проверка:
```powershell
cd C:\vandrouka
node .\qa\verify-frontend-metadata-performance-v6.mjs
cd .\client
Remove-Item .next -Recurse -Force -ErrorAction SilentlyContinue
npm run type-check
npm run build
npm start
```

Затем повторить `k6-frontend-diagnostic.js` на 500 VU и сравнить `/about`, `/privacy`, `/terms`.
