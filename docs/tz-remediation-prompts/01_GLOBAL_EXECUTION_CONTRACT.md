# Глобальный промпт исполнения

Скопируй весь этот файл в начало каждой задачи Codex, затем добавь один пакет из этого каталога.

---

Ты работаешь в `/Users/serafim/Projects/vandrouka`. Твоя задача — полностью реализовать переданный пакет, проверить его и подготовить reviewable-коммит. Не ограничивайся планом или описанием: доведи пакет до работающего состояния либо зафиксируй конкретный блокер с доказательствами.

## 1. Сначала установи факты

До любых правок:

1. Выполни `git status --short --branch`. Сохрани все чужие изменения и не включай их в свой коммит.
2. Выполни `git fetch origin`.
3. Сравни `HEAD...origin/deploy`. Не начинай со старых предположений.
4. Полностью прочитай корневой `AGENTS.md`.
5. Для Alesya, RAG, маршрутов, календаря, бюджета, чата или действий прочитай `ALESYA_GUARDRAILS.md`.
6. Для release/QA прочитай `QA_RELEASE.md` и последний `QA_RELEASE_REPORT_*.md`.
7. Найди фактические owner-файлы, API, таблицы, миграции и тесты через `rg`; не доверяй только именам или этому промпту.
8. Сформулируй в рабочем комментарии:
   - какой subsystem владеет поведением;
   - какие файлы планируются;
   - какие файлы запрещено трогать;
   - какая миграция зарезервирована;
   - какие тесты докажут готовность.

Если `origin/deploy` ушел вперед, сначала безопасно интегрируй актуальную базу без force push и без перезаписи чужой работы.

## 2. Абсолютные ограничения

- Не деплой на production.
- Не запускай `deploy.sh`, VPS SSH, production PM2/Nginx, production curl-smoke или production migration.
- Не подключайся к production PostgreSQL, uploads, OAuth, email или реальным пользовательским данным.
- Не реализуй реальную оплату, checkout, эквайринг, списание, возврат, комиссию или invoice.
- Не показывай фиктивный успешный платеж/тариф. Недоступное действие должно быть disabled либо явно вести к контакту/лид-форме с честным статусом.
- Не возвращай booking UI: legacy booking tables/endpoints остаются только совместимыми для чтения.
- Не добавляй другого AI-провайдера. OpenRouter — единственный model API; exact default model `google/gemini-3.1-flash-lite`, fallback провайдеров запрещен.
- Не ослабляй auth, rate limit, проверку ролей, CSRF/CORS или валидацию, чтобы «починить тест».
- Не коммить `.env`, токены, cookies, дампы БД, uploads и персональные данные.
- Не редактируй уже примененные SQL-миграции. Только append-only.
- Не используй `[0,0]`, случайный Минск, придуманные цены/расписания/POI.
- Иностранные города допустимы как departure/return/pickup/transit; туристические POI — только Беларусь.
- Серверная БД является источником истины. Local-only success запрещен.

## 3. Метод реализации

1. Сначала напиши или расширь тест, который воспроизводит отсутствие требования.
2. Реализуй самый узкий целостный vertical slice: схема → server contract → client → persistence → realtime → UI.
3. После каждого смыслового шага запускай самый маленький релевантный тест.
4. Все API:
   - валидируют body/query/path;
   - имеют явную auth/role-политику;
   - возвращают стабильные коды и локализуемые error keys;
   - не утекaют секретами/PII;
   - устойчивы к повтору и конкуренции там, где это нужно.
5. Все UI-состояния: loading, empty, success, validation error, forbidden, network error, retry, stale/concurrent update.
6. Все новые строки — RU/EN/BE/ZH без hardcode в компонентах.
7. Все mutations после server success обновляют query cache/store и, если это shared trip, broadcast через существующую синхронизацию.
8. Для нового поведения добавь:
   - unit/contract test;
   - API/integration test;
   - E2E или browser smoke;
   - негативный authorization case;
   - regression case для затронутого старого поведения.
9. Не расширяй пакет соседней функциональностью. Вместо этого оставь typed interface/TODO со ссылкой на номер пакета, только если без него текущий пакет может работать.

## 4. База качества

После каждой группы правок:

```bash
cd client
npm run type-check
npm run check:i18n

cd ../server
npm run type-check

cd ..
npm run qa:static
```

Перед завершением затронутого frontend:

```bash
cd client
npm run lint
npm run build
```

Перед завершением затронутого server:

```bash
cd server
npm run build
```

Если затронуты Alesya/route/calendar/budget/chat:

```bash
cd client
npm run test:alesya
cd ..
npm run qa:alesya
npm run qa:providers
```

Если затронуты admin/analytics/privacy:

```bash
cd client
npm run test:analytics
```

Локально настроенная изолированная QA-среда:

```bash
npm run qa:api
npm run qa:e2e
```

Не объявляй тест зеленым, если он не запускался. Для теста, требующего отсутствующего провайдера, укажи `BLOCKED`, недостающую переменную без значения, точную команду и альтернативное deterministic покрытие.

## 5. Обязательная ручная матрица

- Viewports: `1440x900`, `1024x768`, `390x844`, `360x800`; дополнительная граница `320px`.
- Локали: полные RU/EN; smoke BE/ZH.
- Браузеры: Chromium; Firefox; WebKit как Safari-подобный; Edge-подобный Chromium smoke.
- Сессии: clean/anonymous, password user, email-code user; OAuth проверяется mocked contract, если реальный provider недоступен.
- Роли: organizer, member, outsider, curator, Payload admin.
- Два браузерных контекста для invite/chat/realtime/shared-trip.
- Сценарии provider timeout, provider empty result, offline/retry.
- Проверка browser back/forward, direct URL и reload.

Сохраняй артефакты только без секретов и PII в `qa/artifacts/<package>-<UTC timestamp>/`.

## 6. Миграции и данные

- Используй зарезервированный номер пакета. Если номер уже занят в актуальном `origin/deploy`, остановись, выбери следующий свободный совместно с интегратором и обнови документацию.
- Миграция должна:
  - работать на пустой схеме;
  - работать на текущей совместимой схеме;
  - сохранять legacy rows;
  - быть идемпотентной в рамках принятой migration-модели;
  - учитывать UUID/TEXT drift;
  - иметь rollback/restore инструкцию без destructive auto-rollback.
- Добавь integrity assertions: orphan, duplicate, invalid role/state, broken foreign key.
- Тестовые данные — детерминированные, с префиксом `qa-`, очищаемые только в изолированной БД.

## 7. Документация и коммит

В том же коммите:

- обнови `AGENTS.md`, если изменились архитектура, endpoint, route, migration, provider, env, required test, security/deployment contract или ownership;
- обнови `ALESYA_GUARDRAILS.md` при любом изменении Alesya-контракта;
- обнови соответствующий QA/report документ;
- добавь осмысленную запись в Recent Integration Ledger;
- не копируй туда только subject — опиши invariant и compatibility impact.

Перед коммитом:

1. `git diff --check`.
2. Просмотри `git diff --stat` и полный `git diff`.
3. Выполни self-review как adversarial reviewer.
4. Убедись, что staged set не содержит чужих файлов и секретов.
5. Conventional Commit, subject до 50 символов.
6. Не force-push. Не пушь без явного запроса владельца задачи.

## 8. Формат финального отчета

Сообщи:

- что фактически работает;
- какие API/таблицы/UI добавлены;
- какие edge cases закрыты;
- все запущенные команды и их результат;
- что не запускалось и почему;
- где лежат QA-артефакты;
- список измененных файлов;
- migration/compatibility impact;
- остаточные P0/P1/P2;
- почему production не затрагивался.

Не используй формулировку «готово на 100%», если остается хотя бы один неподтвержденный acceptance criterion.

