# Пакет 07 — заявки поставщиков и календарь событий

## Цель

Реализуй публичные формы заявки каталога и события, moderation workflow в Payload/admin, email acknowledgement и календарь только из одобренных событий.

## Миграция

Зарезервирована `030_supplier_event_submissions.sql`.

Таблицы operational submissions/events должны жить в `public`; Payload читает/мутирует через allowlisted admin API, не создает зеркало.

## Форма поставщика каталога

Минимальные поля:

- тип заявителя/организации;
- название;
- УНП или аналог, если применимо, с возможностью «физлицо»;
- контактное лицо;
- email/телефон;
- сайт/social;
- тип объекта/услуги;
- название и описание;
- адрес/region/city;
- coordinates либо запрос геокодирования;
- рабочие часы/сезонность;
- ценовая информация как заявленная поставщиком, не как подтвержденная;
- accessibility;
- до согласованного лимита изображений;
- подтверждение прав на контент/фото;
- согласие на обработку данных;
- comment.

## Форма события

- organizer identity/contact;
- event title;
- description;
- category;
- venue/address/coordinates;
- start/end datetime и timezone;
- recurrence, если нужна;
- price/free marker;
- official ticket/source URL;
- age/accessibility;
- images with rights;
- consent and moderation acknowledgement.

## Workflow

Состояния:

`draft` (admin only if applicable) → `submitted` → `in_review` → `approved|rejected|changes_requested` → `published|archived`.

Инварианты:

- публичная отправка сразу `submitted`, никогда `published`;
- reason обязателен для reject/changes requested;
- approved catalog submission не создает duplicate POI автоматически;
- публикация требует отдельного moderation action;
- каждое действие audited;
- submit idempotency key предотвращает double click duplicates;
- applicant получает acknowledgement и финальный статус только через configured fake/real transport chain; failure доставки не публикует и не теряет заявку.

## Upload security

- MIME sniffing, расширение, размер, count, image dimensions;
- randomized server filename;
- antivirus/test stub boundary;
- strip EXIF/GPS;
- никакого SVG/HTML;
- path traversal и polyglot tests;
- private uploads до публикации;
- rights/license statement хранится отдельно;
- rejected/orphaned files очищаются только по retention job с audit.

## Events

- Удали static/pseudorandom event behavior из пользовательского результата.
- Public event API возвращает только published, date-window bounded events.
- Timezone Europe/Minsk обрабатывается явно; UTC storage.
- Прошедшие события архивируются/скрываются по политике.
- Calendar filtering по date/category/region.
- Empty state честный.
- Нельзя показывать заявленную цену как проверенную без маркировки source/freshness.

## Abuse protection

- rate limit per IP plus normalized contact fingerprint;
- honeypot/time-to-submit;
- CSRF/origin policy;
- CAPTCHA только adapter/configurable, без блокировки accessibility;
- no email enumeration;
- PII не уходит в analytics/logs;
- retention/delete policy.

## Тесты

- RU/EN full и BE/ZH smoke для обеих форм;
- valid supplier/event submissions;
- validation boundary каждого поля;
- double submit/idempotency;
- upload MIME/polyglot/oversize/EXIF/path traversal;
- anonymous cannot approve;
- role matrix approve/publish/reject;
- reason required;
- public excludes submitted/rejected/future-unpublished;
- timezone and date edges;
- email success/failure/retry with correct recipient;
- audit trail;
- no PII in logs/PostHog;
- approved catalog merge detects duplicate coordinates/name.

## Focused checks

```bash
cd client
npm run payload:generate
npm run test:analytics
cd ..
npm run qa:api
npm run qa:e2e -- --grep "supplier|event|moderation"
```
