# Пакет 13 — экспорт, read-only share и QR

## Зависимости

После 09; полная приемка после 10–12.

## Цель

Прочитай `ALESYA_GUARDRAILS.md`. Создай согласованный trip snapshot для PDF/XLSX/share: даты, все точки/карта, календарь, participants/origins и per-person/общий budget. Добавь revocable read-only link и QR.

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

## Focused checks

```bash
npm run qa:api
npm run qa:e2e -- --grep "export|share|QR"
```

Automated test обязан render/inspect PDF и открыть XLSX parser-ом.
