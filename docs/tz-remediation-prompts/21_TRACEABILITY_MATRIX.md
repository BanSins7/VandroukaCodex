# Матрица покрытия ТЗ

Матрица обновляется после каждого пакета. `Evidence` не может быть «посмотрел код»: нужна команда, test name, screenshot, report или migration assertion.

Не загружай всю матрицу в обычную задачу. Для пакета `NN` найди только его строки через `rg '\| NN(,| |\|)' docs/tz-remediation-prompts/21_TRACEABILITY_MATRIX.md`; полный файл нужен пакету 20.

Статусы:

- `BASELINE`: что реально есть на коммите `3d44a49`;
- `TARGET`: какой пакет закрывает;
- `PASS/FAIL/BLOCKED`: заполняется исполнителем;
- `EXCLUDED`: только реальная оплата/эквайринг и production deploy.

| Требование ТЗ / комментарий заказчика | Baseline на 3d44a49 | Target | Обязательное evidence |
|---|---|---|---|
| Анонимный предварительный маршрут | Нет | 04 PASS `15fbf4a` | `qa/e2e/guest-planner.spec.mjs`, DB zero rows |
| Не более 5 точек гостю | Нет | 04 PASS `15fbf4a` | client/server guest-planner tests |
| Departure/destination/dates/people/budget questionnaire | Частично только auth onboarding | 04 PASS `15fbf4a` | localized E2E + boundary validation |
| Landing ясно объясняет продукт и ведет к planner | Есть, заказчик считает нецепляющим | 22 | before/after screenshots + CTA E2E |
| Все публичные разделы доступны из меню | Частично | 22 | localized route inventory |
| Реальные POI-карточки на первом плане | Запрятаны | 22 | published card/empty-state E2E |
| Иностранное отправление, POI только Беларусь | Частично | 04,05,11 | scope tests |
| Canonical каталог достопримечательностей | Есть, требует QA | 05 | catalog report |
| Питание в каталоге | Есть частично | 05 | category/API tests |
| Проживание/transport как свежие данные | Live/partial | 05,11 | provider freshness/failure |
| Фото с источником и правами | Неполно | 05,07 | license/source report |
| Категории culture/food/nature/entertainment | Есть риск mapping | 05 | nonzero filter tests |
| Public pages из CMS | Static/partial | 06 | draft/publish/cache E2E |
| FAQ из CMS | Collection есть, public wiring partial | 06 | public/admin tests |
| Title ≤125/body ≤15k/rich/SEO | Неполно | 06 | schema boundary tests |
| Draft/preview/publish workflow | Частично | 06,07 | role/audit tests |
| Заявка поставщика каталога | Нет | 07 | public form + moderation |
| Заявка события | Нет | 07 | public form + moderation |
| Upload/photo rights/consent | Нет полного flow | 07 | attack + consent tests |
| Календарь реальных событий | Static/pseudorandom | 07 | approved-only event API |
| Email acknowledgement | Providers есть, формы нет | 07 | fake-mail assertions |
| Центр уведомлений | Нет | 08 | API/UI/WS tests |
| Напоминания за 24ч и 1ч | Нет | 08 | fake-clock worker tests |
| Email/push preferences | Partial settings | 08 | channel fallback tests |
| Calendar/chat/push delivery | Нет полного | 08 | ICS/chat-system/push-adapter tests |
| Максимум 8 участников | Не enforced | 09 | concurrent final-slot test |
| Приглашает только organizer | Нет, member может | 09 | 403 member test |
| Нельзя войти по одному tripId | Уязвимый join flow | 09 | outsider/IDOR tests |
| Accept/decline/revoke/expire | Partial | 09 | lifecycle tests |
| Organizer remove/member leave | Частично | 09 | API+E2E |
| Organizer close/archive group | Неполно | 09 | lifecycle/read-only tests |
| Роль куратора | Нет | 09 | assignment/scope/revoke |
| Авторство выбранных активностей | Ломается bulk PUT | 10 | immutable author regression |
| Совместные изменения realtime | Частично | 10 | two-browser exactly-once |
| Origin/destination каждого участника | Нет | 11 | 1..8 plan tests |
| Линия/цвет/режим каждого участника | Нет в current map | 11 | visual+a11y evidence |
| Стоимость/расписание транспорта | Partial volatile | 11 | freshness/degraded tests |
| Domestic flights hidden, car no booking | Contract есть | 11 | regression tests |
| Индивидуальный бюджет | DB partial, UI нет | 12 | per-person math tests |
| Organizer общий итог | Частично | 12 | invariant/property tests |
| Activity/transport/lodging/food breakdown | Нет полного | 12 | linked source tests |
| Realtime budget | Частично | 12 | two-browser test |
| Chat text realtime/history | Есть, не доказано | 23 | WS two-browser/reload |
| Chat mentions/emojis | Не доказано | 23 | mention/emoji tests |
| Chat reconnect/pagination/idempotency | Не доказано | 23 | disconnect/retry tests |
| «Чат с AI-гидом Алесей» в навигации | Требуется переименование | 15,23 | locale/nav test |
| Alesya route/calendar context | Есть частично | 23 | curated evaluation |
| Alesya historical/local/transport knowledge | Неполно | 05,23 | RAG coverage report |
| Alesya factual/live-source truthfulness | Заказчик отмечает ошибки | 23 | adversarial/provider suite |
| PDF export | Есть partial | 13 | extracted content + render |
| XLSX export | Generator partial | 13 | parser/formula injection |
| Карта/все отправления в export | Неполно | 13 | snapshot assertions |
| Уникальная read-only ссылка | Неполно | 13 | token/revoke/cache tests |
| QR | Partial | 13 | decode test |
| Профиль имя/email/password/settings/delete | Частично есть | 14 | auth/profile E2E |
| RU/EN/BE/ZH profile language | Есть contract | 14 | route persistence |
| Тариф и срок | Fake/local partial | 14 | server truth tests |
| Admin CRUD тарифных определений | Неполно | 14 | draft/publish/role tests |
| Manual entitlement audit без оплаты | Нет полного | 14 | authorization/audit tests |
| Реальная оплата | Не реализована | EXCLUDED | Явно отсутствует, без fake success |
| Dashboard/header/navigation | Partial/current shell | 15 | route inventory/E2E |
| Footer/legal/support | Неполно | 15 | responsive routes |
| Mobile 320px | Не доказано | 15,20 | screenshots/overflow |
| Keyboard/WCAG | Не доказано | 15,20 | automated+manual |
| Chrome/Firefox/Safari/Edge | Не доказано | 15,20 | browser matrix |
| Payload — единственный admin | Есть | 16 | route/source audit |
| Mandatory admin 2FA | Optional | 16 | TOTP/recovery tests |
| Admin IP allowlist fail-closed | Нет при empty env | 16 | config/spoof tests |
| Admin roles/field allowlists | Частично есть | 16 | full matrix |
| Audit | Есть частично | 16 | mutation coverage |
| Technical monitoring | Partial health | 16 | degraded metrics tests |
| Честная product analytics/statistics | Частично PostHog | 24 | known-fixture formula report |
| Contact/support ticket lifecycle | Contact partial | 24 | form/email-failure/admin E2E |
| Partner/sponsored material disclosure | Неполно | 07,24 | label/ranking/privacy tests |
| PostHog consent/browser-only | Есть contract | 16,19 | analytics tests |
| Daily backup | Только документация | 17 | QA backup artifact |
| Separate storage 30 days | Не реализовано | 17 | adapter/dry-run report |
| Restore drill | Нет evidence | 17 | isolated restore smoke |
| Data integrity checks | Partial/ad hoc | 17 | assertion report |
| 500 registered users | Нет load evidence | 18 | target report |
| WebSocket load | Нет | 18 | latency/disconnect metrics |
| DB pool/query performance | Нет report | 18 | metrics/query plans |
| Auth/session safety | Реализовано частично | 19 | regression matrix |
| Password reset через email | Есть, не демонстрировалось | 14,19 | expiry/replay/enumeration tests |
| Authorization organizer/member/outsider/curator/admin | Неполно | 09,19 | endpoint matrix |
| CSRF/CORS/headers/rate limit | Partial | 19 | negative tests |
| Upload/SSRF/XSS/formula injection | Неполно | 07,13,19 | adversarial suite |
| Privacy, PII, consent, retention | Partial | 16,17,19 | sanitized report |
| OpenRouter only | Есть contract | 05,19,20 | provider/static tests |
| Alesya scope/budget/action guards | Есть, требует regression | 10–13,19,20 | Alesya suites |
| Empty/current migration compatibility | Partial | Каждый migration +20 | dual-schema report |
| RU/EN full + BE/ZH smoke | Частично | Все UI +20 | i18n + browser report |
| Production deployment | Запрещен сейчас | EXCLUDED | No deploy statement |

## Как обновлять

После пакета добавь к соответствующим строкам:

- commit SHA;
- test file/test name;
- command;
- artifact path;
- status;
- defect ID, если fail;
- точную причину, если blocked.

## Финальная проверка полноты

Перед закрытием пакета 20:

1. Ни одной строки без target.
2. Ни одного `PASS` без evidence.
3. Ни одного `BLOCKED` без owner/next action.
4. Ноль `FAIL/BLOCKED` уровня P0/P1.
5. `EXCLUDED` только для реальной оплаты и production deployment.
6. Deferred partner monetization/commission не выдается за реализованную функцию.
