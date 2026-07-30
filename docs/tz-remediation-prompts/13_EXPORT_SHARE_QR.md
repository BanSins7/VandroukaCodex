# Пакет 13 — экспорт, read-only share и QR

## Зависимости

После 09; полная приемка после 10–12.

## Готовый промпт

Применяй `01_GLOBAL_EXECUTION_CONTRACT.md` и `ALESYA_GUARDRAILS.md`. Доведи экспорт поездки до полного, воспроизводимого и защищенного snapshot: даты/время, все точки/карта, календарь, участники и отправления, per-person/общий бюджет. Добавь revocable read-only share link и QR на нее.

## Миграция

Зарезервирована `034_public_share_tokens.sql`.

## Share security

- cryptographically random raw token;
- DB хранит hash, trip, creator, createdAt, expiresAt, revokedAt, lastAccessAt;
- token scoped read-only;
- optional password только если безопасно hashed и product UX готов;
- organizer only creates/revokes;
- member/curator не создают public link;
- generic 404 для invalid/expired/revoked;
- rate limit;
- robots noindex/nofollow, no analytics PII;
- no internal IDs/tokens/member emails/security fields;
- rotate/revoke UI;
- existing active links listed without raw token.

Если ТЗ требует «уникальную ссылку», uniqueness должна обеспечиваться token entropy/constraint, не sequential ID.

## Snapshot semantics

Определи и реализуй одну модель:

- live read-only view с `updatedAt`, либо
- immutable versioned snapshot.

Рекомендуется versioned snapshot для PDF/Excel/QR consistency, с явной кнопкой regenerate. Share page должна честно показывать дату актуальности.

## Содержание

- название, description, locale, dates/timezone;
- route days and all valid points;
- text map legend и map image/URL без потери points;
- calendar;
- participant names в согласованном privacy scope;
- origins/transport modes/status;
- budget total and per-person breakdown;
- source/freshness labels для estimates;
- organizer contact только по explicit consent;
- no booking/payment claims.

Форматы:

- PDF;
- XLSX/CSV-ready workbook, если текущий Excel generator существует;
- printable/share web;
- QR кодирует HTTPS share URL, не personal data JSON;
- optional calendar `.ics` остается отдельным корректным экспортом.

## Безопасность генераторов

- escape spreadsheet formula injection (`= + - @`);
- sanitize filenames;
- bounded image fetch/SSRF;
- font/locales RU/BE/ZH;
- no temp-file leaks;
- deterministic layout and page breaks;
- huge trip bounded;
- PDF metadata без token/email;
- expired share нельзя получить из cached response.

## Tests

- create/view/revoke/expire/rotate;
- role matrix;
- token hash not raw;
- cache revocation;
- no PII/internal fields;
- PDF text extraction contains required sections;
- visual render page QA;
- XLSX formulas neutralized and totals exact;
- QR decodes to expected URL;
- RU/EN/BE/ZH glyphs;
- 8 participants and multi-day route;
- missing images/provider failure;
- concurrent regeneration;
- direct/reload/mobile print.

## Acceptance

- Один snapshot дает согласованные PDF/XLSX/share данные.
- Share read-only и отзывается немедленно.
- QR не содержит секретов кроме самого bounded share URL.
- Все отправления и per-person budgets включены после merge пакетов 11/12.
- Экспорт не создает booking/payment illusion.

## Проверки

```bash
cd client
npm run type-check
npm run check:i18n
npm run test:alesya
npm run build
cd ../server
npm run type-check
npm run build
cd ..
npm run qa:static
npm run qa:api
npm run qa:e2e -- --grep "export|share|QR"
```

Дополнительно render/inspect PDF и открыть XLSX библиотекой-парсером в automated test.

