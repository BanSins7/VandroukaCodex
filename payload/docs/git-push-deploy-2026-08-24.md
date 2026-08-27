# BELTRIP — Git push и production release (2026-08-24)

Этот релиз закрывает контур Admin/CMS, регистрацию, официальный каталог BELTRIP, Catalog 2.0, Alesya/RAG, импорт календаря из документа 05.05.2024, фотографии и fail-closed production release.

## Что должно появиться после успешного content release

- Чистая русскоязычная CMS без старых сущностей универсальной заготовки.
- BELTRIP Admin login/account с фирменным логотипом и рабочими разделами платформы.
- Публичный каталог с тематическими фильтрами и отдельными статусами UNESCO.
- Проверенные карточки UNESCO, национальных парков, заповедников/заказников, Ramsar/biosphere, религиозных, этнографических, военно-исторических, гастрономических, активных, образовательных, деловых и промышленных объектов.
- Отдельная карточка площадки праздника «Купалье — Александрия собирает друзей» с координатами и тегами `ethno-tourism`, `event-tourism`, `agritourism`.
- Публично публикуются только карточки с валидными координатами и rights-approved stored WebP. Strict gate требует не менее 1200x675; нормализатор хранит изображение до 1600 px по ширине.
- Alesya получает карточки через канонический каталог/RAG, а не создает POI из текста источника.
- В CMS Events синхронизируются ровно 179 записей из документа 05.05.2024 как исторический архив 2024 года. Год не переносится в 2026.
- Календарь умеет реальный год/месяц/день, диапазоны дат, выбранный день, ближайшее событие и отдельный архив 2024.

## Финальная CMS перед push

В этом релизе CMS дополнительно приведена к рабочему редакторскому виду:

- длинные формы Events, Pages, Page Blocks, Blog, Media, Menu/Links, Site Texts и Site Settings разбиты на смысловые сворачиваемые блоки;
- обычные boolean-поля Payload выглядят как понятные переключатели «вкл/выкл», а не как одиночные голые галочки;
- Save/Publish-кнопки Payload выровнены;
- в операционных таблицах оставлены полезные столбцы вместо десятков технических полей;
- в Catalog редактирование разбито на «Основное», «Тематики и Алеся», «Местоположение», «Посещение», «Источник», «Публикация»;
- публичность Catalog управляется одним `content_status`: `published` включает публичную карточку, остальные статусы её скрывают;
- фото каталога проверяются в том же редакторе: сверху видна текущая фотография и состояние прав, ниже — кандидаты/лицензии/откат; вручную опубликовать карточку без подтверждённого фото нельзя.

Перед commit желательно открыть локально `/admin` и руками проверить: Events, Pages, Page Blocks, Media и `?resource=catalog`. Статический инвариант этого UX также входит в `./scripts/pre-push-release-check.sh`.

## 1. Перед push

Из корня реального Git-репозитория:

```bash
./scripts/pre-push-release-check.sh
```

Если исходный DOCX находится рядом и нужна дополнительная byte-for-byte проверка генератора:

```bash
EVENT_DOCX_PATH=/absolute/path/to/source-05-05-2024.docx \
  ./scripts/pre-push-release-check.sh
```

Затем убедиться, что локальные секреты не попадают в commit:

```bash
rm -f client/.env.local \
      server/.env.local \
      server/landing/.env.local \
      server/geoapify.local.key

git status --short
git diff --check

# Рекомендуемый dependency-backed gate, если зависимости уже установлены:
(cd client && npm run type-check && npm run build)
(cd server && npm run type-check && npm run build)

git add -A
git diff --cached --check
```

Настоящие production `.env` на VPS не удаляются: `deploy.sh` не синхронизирует их из Git.

## 2. Commit и push

Production branch проекта — `deploy`.

```bash
git fetch origin
git checkout deploy
git pull --ff-only origin deploy

# После наложения release overlay / переноса готового дерева:
git add -A
git diff --cached --check
git commit -m "feat: finish BELTRIP official catalog CMS and events release"
git push origin deploy
```

Не использовать force-push.

## 3. До content release — сделать backup PostgreSQL

Strict content release намеренно отказывается запускаться без явного подтверждения backup.

Пример для VPS, если `DATABASE_URL` уже доступен в shell:

```bash
mkdir -p /var/backups/beltrip
pg_dump --format=custom --no-owner --no-acl \
  --file="/var/backups/beltrip/beltrip-$(date +%Y%m%d-%H%M%S).dump" \
  "$DATABASE_URL"
```

Если `DATABASE_URL` хранится только в `/var/www/vandrouka/server/.env`, используйте ваш текущий production backup procedure. Не печатайте строку подключения в логи/чат.

## 4. Production deploy + официальный контент

На VPS:

```bash
cd /var/www/vandrouka-git

RUN_OFFICIAL_CONTENT_RELEASE=1 \
CONFIRM_DB_BACKUP=1 \
PUBLIC_URL=https://beltripplanner.com \
./deploy.sh
```

Перед сборкой landing `deploy.sh` читает `FRONTEND_URL` сначала из `/var/www/vandrouka/server/.env.production`; если значение отсутствует, безопасный fallback — `https://beltripplanner.com`.

`deploy.sh` делает в нужном порядке:

1. `git pull --ff-only origin deploy`;
2. синхронизацию server/landing runtime;
3. SQL migrations;
4. server + landing build;
5. Payload production migrations;
6. CMS site-content sync;
7. импорт 179 событий документа;
8. Next.js production build;
9. restart PM2 + health checks;
10. strict Belarus.by catalog release;
11. повторный event sync, cache revalidation и public smoke tests.

## 5. Почему официальный каталог fail-closed

`npm run catalog:release:belarus-by` не публикует неполноценную карточку. Цепочка требует:

- schema preflight;
- importer plan без `needsReview`;
- безопасный apply curated registry;
- rights-verified high-resolution photo для каждой official-source карточки;
- atomic publication только готовых imported drafts;
- coverage checks по обязательным темам;
- отдельную проверку Alexandria;
- отдельную проверку объекта Предварительного списка деревянной архитектуры Полесья через Свято-Никитскую церковь в Здитово;
- canonical catalog validation;
- RAG reindex для Alesya;
- post-index проверку, что каждая опубликованная official-source карточка реально присутствует в canonical RAG Алеси.

Если Wikimedia/права/размер фото/координаты/схема БД не проходят gate, команда завершается ошибкой и новая draft-карточка не становится публичной. Нельзя ослаблять эти проверки ради зеленого deploy.

## 6. Public smoke после релиза

`scripts/release-official-content.sh` автоматически проверяет:

- API CMS Events доступен;
- не менее 179 архивных source events 2024;
- исторические даты не сдвинуты;
- у каждого source event есть изображение;
- публично находятся карточки UNESCO World Heritage, Tentative (Здитово), Intangible и eco-tourism с фотографиями;
- публично находятся четыре национальных парка и минимум один nature reserve;
- публично находится Alexandria;
- у публичных карточек есть `id`, название, координаты Беларуси и stored photo;
- Alexandria имеет `ethno-tourism` + `event-tourism`;
- каталог реально отдает WebP по публичному photo route.

Только после этих проверок скрипт печатает:

```text
[official-content] READY: strict release gates passed.
```

## 7. Историческая схема БД

В переданном snapshot репозитория присутствует новая migration `052_catalog_v2_taxonomy_sources_photos.sql`, но нет полного исторического набора `001-051`. Для уже существующей production БД это допустимо только если базовая схема ранее была развернута штатными migrations; preflight проверяет нужные production relations/columns до content release.

Для абсолютно чистой БД требуется восстановить реальный набор исторических migrations из canonical Git history/backup. Нельзя генерировать вымышленные `001-051`.

## 8. Осознанное отличие от старого ТЗ

Admin оставлен без 2FA в соответствии с последним продуктовым решением/запросом. IP allowlist и остальные административные ограничения не заменяют факт этого расхождения со старой версией ТЗ. Если приемка должна буквально соответствовать старому документу, это изменение нужно формально согласовать или вернуть 2FA отдельным решением.
