# Пакет 05 — каталог, качество контента и права на изображения

## Готовый промпт

Применяй `01_GLOBAL_EXECUTION_CONTRACT.md` и прочитай `ALESYA_GUARDRAILS.md`. Доведи canonical catalog до проверяемого источника туристических мест, питания и связанных данных Беларуси. Не превращай volatile lodging/transport данные в выдуманный статический каталог.

## Владение

- `server/src/seeds/**`, `server/src/catalog/**`;
- catalog/RAG read APIs и validation scripts;
- admin catalog fields, если не затрагивается общий admin shell;
- client catalog card metadata/fallback;
- QA catalog checks;
- migration — только если реально нужна новая схема; координатор назначает следующий свободный номер, не занимать `029..034`.

Не менять planner/group/budget/notifications. Не восстанавливать booking UI.

## Модель данных

Для каждого stable POI:

- stable ID;
- canonical name и локализованные RU/EN/BE/ZH варианты или явно отмеченный fallback;
- normalized category `culture|food|nature|entertainment`;
- raw source category;
- Беларусь: region/city/address;
- latitude/longitude и источник геокодирования;
- short/long description;
- accessibility/contact/site/opening-hours fields только если подтверждены;
- source URL, fetched/verified timestamp;
- content status `draft|pending|published|rejected|archived`;
- moderation author/time;
- photo attribution/license/source URL;
- last verification and stale marker.

Не заполняй неизвестное выдуманным значением. `null + unavailable label` лучше фикции.

Поля карточки по ТЗ — описание, категория, фото, стоимость посещения, рейтинг и время посещения — отображаются только с корректной семантикой:

- неизвестная стоимость — `null/уточняйте`, не ноль и не выдуманная цена;
- рейтинг требует названного источника, шкалы и количества оценок; иначе не показывается;
- время посещения — рекомендуемая длительность с источником/редакторской отметкой, не режим работы;
- режим работы и цена имеют freshness/stale marker;
- фильтры city/category/price range работают server-side и не исключают записи с неизвестной ценой молча: политика явно показана пользователю.

## Изображения

- Хранить происхождение каждого изображения.
- Проверять разрешенный license/use contract.
- Не hotlink без допустимого источника.
- Блокировать `data:`, локальные path traversal, private network URL.
- Broken upstream image схлопывает область без серого travel-fallback.
- Alt описывает место, а не «image».
- Изображение профиля поездки только из включенных POI.
- Добавить отчет missing/broken/unlicensed, но не удалять production-like данные автоматически.

## Категории и API

- Сохранить `CATEGORY_GROUPS` совместимость с normalized и legacy raw values.
- Filter/search/city/pagination возвращают стабильный порядок.
- Price range имеет валидные границы и документированное поведение для unknown price.
- Ограничить page size.
- Published public query не видит draft/rejected/internal RAG data.
- Admin видит moderation metadata по role allowlist.
- RAG индексирует только разрешенный published content.
- Не индексировать PII из supplier submissions.

## Live data boundary

Lodging, transport, tickets, prices, availability, opening hours:

- получать через существующие live adapters;
- показывать source и freshness;
- provider failure → empty/degraded, не static fake;
- cache bounded TTL;
- SSRF/timeout/size guards;
- не выдавать OSM result как подтвержденное партнерское предложение.

## Проверки данных

Добавь `catalog:validate`/отчет:

- duplicate names/coordinates/source IDs;
- coordinates outside Belarus;
- missing category/locales/source/license;
- unsafe URLs;
- stale data;
- invalid RAG linkage;
- count by category/locale/region/status;
- deterministic nonzero exit for blocking violations.

Критические: foreign POI, invalid coordinate, unsafe URL, unpublished public leak, duplicate stable ID.

## Тесты

- normalized categories возвращают результаты для всех четырех групп;
- legacy category compatibility;
- city filter;
- public excludes draft/rejected;
- admin permissions;
- RAG reindex failure остается `pending`;
- broken photo behavior;
- license/source rendering;
- SSRF cases for photo/live URLs;
- provider timeout/empty result;
- seed idempotency;
- existing catalog rows preserved.

## Acceptance

- Каталог не содержит ложных туристических точек вне Беларуси.
- Нет фиктивных цен/расписаний/доступности.
- Каждое отображаемое фото имеет проверяемое происхождение либо не показывается.
- Four-category filters не возвращают ложный zero из-за mapping.
- Public/admin/RAG visibility разделены.
- Отчет качества воспроизводим и приложен как sanitized artifact.

## Проверки

```bash
cd server
npm run catalog:validate
npm run type-check
npm run build
cd ../client
npm run type-check
npm run check:i18n
npm run test:alesya
cd ..
npm run qa:static
npm run qa:api
npm run qa:alesya
```
