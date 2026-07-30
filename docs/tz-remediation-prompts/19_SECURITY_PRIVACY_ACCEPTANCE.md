# Пакет 19 — security/privacy приемка

## Готовый промпт

Применяй `01_GLOBAL_EXECUTION_CONTRACT.md`. Проведи системный security/privacy hardening и acceptance по всей локальной реализации. Исправляй только подтвержденные дефекты, сохраняй Auth.js + Express contract и не ослабляй guardrails.

## Scope

- auth/session/token/cookies;
- authorization по ресурсам;
- input/upload/output;
- CSRF/CORS/security headers;
- rate limits/abuse;
- WebSocket;
- SSRF/external URLs;
- admin;
- privacy/analytics;
- dependency/secret scanning;
- data export/delete/retention;
- local release config validation HTTPS/WSS contract без deploy.

## Threat model

Опиши assets, actors, trust boundaries:

- anonymous, authenticated, organizer/member/outsider/curator/admin;
- browser ↔ Next ↔ Express ↔ PostgreSQL;
- Auth.js/OAuth/email/OpenRouter/maps/live providers;
- Payload;
- uploads;
- WebSocket;
- share/invite tokens;
- backup artifacts.

Для каждого high-risk flow зафиксируй abuse case и test.

## Auth/session

- httpOnly/Secure/SameSite/path/domain;
- access/refresh rotation, concurrent reuse/replay;
- logout clears Auth.js, Express refresh, cookies, Zustand;
- transient 5xx/network не revoke;
- explicit 401/403 handling;
- password hashing current safe settings;
- email verification concurrent challenges/replay/expiry;
- OAuth state/PKCE/callback exact host;
- no auth token in URL/log/localStorage.

## Authorization matrix

Для каждого endpoint/resource:

- anonymous;
- organizer;
- member;
- outsider;
- curator;
- admin.

Добавь tests IDOR/BOLA: подмена trip/user/message/budget/share/invite IDs. UI hiding не считается защитой.

## Input/output

- schema validation and bounds;
- SQL injection through parameterization;
- XSS/rich text;
- spreadsheet/formula injection;
- path traversal/upload polyglot;
- open redirect;
- SSRF/DNS rebinding/private IP;
- unsafe action URL;
- JSON/body/query size;
- error redaction.

## Browser/network

- CSP совместимая с Next/maps без wildcard secrets;
- HSTS только production HTTPS;
- frame-ancestors;
- content type/nosniff/referrer/permissions policy;
- local OAuth не upgrade на HTTPS;
- CORS exact origins;
- state-changing CSRF/origin checks;
- WSS production contract and WS auth/revocation/rate limit.

## Privacy

- PostHog browser-only consent-first;
- no server personal key in public bundle;
- no PII in analytics, logs, URLs, metrics, artifacts;
- supplier submissions retention/consent;
- account export only owner;
- delete/anonymize preserves required shared/audit integrity;
- backups and test fixtures documented.

## Scanning

- `git grep`/scanner for secrets and tracked env;
- dependency audit reviewed, not blind breaking upgrades;
- SBOM/license report if tool available;
- client bundle scan for server-only env;
- source maps/config exposure.

Не публикуй обнаруженный secret в отчете. Если real secret найден в history/current tree, сообщи путь/тип и необходимость rotation без значения.

## Tests

- auth regression matrix;
- concurrent refresh;
- all IDOR cases;
- rate-limit bypass headers/IP;
- CSRF/CORS;
- WS unauthorized subscription/message;
- XSS/SQLi/SSRF/path traversal/open redirect;
- upload attacks;
- invite/share token entropy/revoke;
- admin TOTP/IP;
- analytics consent;
- error/log/artifact redaction;
- config check for HTTPS public URLs in production-like env without contacting production.

## Severity/gate

- P0: exploitable auth bypass/data destruction/secret exposure — zero.
- P1: cross-user data access, durable corruption, major privacy breach — zero.
- P2: bounded defense-in-depth/accessibility/privacy issue — documented owner/date.

Нельзя закрыть finding только комментарием; нужен fix + regression test либо explicit accepted-risk вне полномочий.

## Acceptance

- Zero open P0/P1.
- Матрица endpoints/roles покрыта automated tests.
- No tracked secrets/production env.
- Provider failure не включает bypass.
- Security headers/config валидны для local и production-like values.
- Production не сканируется активно и не затрагивается.

## Проверки

```bash
cd client
npm run type-check
npm run test:analytics
npm run build
cd ../server
npm run type-check
npm run build
cd ..
npm run qa:static
npm run qa:api
npm run qa:e2e
```

Дополнительно запусти approved dependency/secret scanners и приложи sanitized report.

