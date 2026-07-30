# Пакет 16 — безопасность Payload admin и технический мониторинг

## Готовый промпт

Применяй `01_GLOBAL_EXECUTION_CONTRACT.md`. Усиль единственный поддерживаемый admin `/admin`: обязательная 2FA, fail-closed IP policy в production-like configuration, least-privilege roles, audit и техническая наблюдаемость. Не создавай второй admin и не дублируй operational tables.

## Владение

- `client/src/admin/**`, `client/src/payload/**`, `client/src/app/api/admin/**`;
- server health/readiness/admin operational endpoints;
- security config validation;
- audit/monitoring tests/docs.

## 2FA

- superadmin/admin/content-manager/moderator не получают полноценную admin session без TOTP enrollment/verification по policy;
- recovery codes one-time, hashed, shown once;
- rate limit and lockout/backoff;
- sensitive actions require recent 2FA;
- reset/enrollment audited;
- reset path не опирается только на email possession;
- test clock drift window bounded;
- no TOTP secret in logs/API after setup.

## IP allowlist

- production-like mode требует непустой валидный `ADMIN_ALLOWED_IPS` либо явно документированную безопасную alternative policy;
- empty/malformed config fail-closed, не «разрешить всем»;
- trusted proxy chain валидируется; не доверять arbitrary `X-Forwarded-For`;
- localhost QA allowlist explicit;
- IPv4/IPv6/CIDR tests;
- public app API не наследует admin restriction.

Никаких реальных production env changes/deploy.

## Role matrix

- superadmin: admin accounts/roles/audit;
- admin: allowed operational moderation;
- content-manager: content catalog/pages/FAQ/news/events/submissions;
- moderator: review/limited actions;
- field allowlists;
- no password hashes/tokens/OAuth IDs/embeddings/cache payload;
- admin view operational data live from `public`, no mirror collection;
- every mutation writes actor/action/resource/before-safe/after-safe/time/IP correlation without secret/PII excess.

## Monitoring

Local/staging-ready:

- liveness vs readiness;
- DB/migration state;
- email configured provider readiness without secret;
- OpenRouter/provider state without making expensive call on every health;
- notification outbox backlog/failures;
- RAG/catalog pending/failure;
- WebSocket connection/error counters;
- HTTP latency/error/rate-limit metrics;
- backup age hook from package 17;
- build/git SHA.

Avoid high-cardinality user/trip labels and PII. Define warning/critical thresholds and sanitized diagnostics.

## Content/admin queues

После merge 06/07 admin показывает:

- drafts/pending moderation;
- RAG retry state;
- supplier/event submissions;
- audit;
- technical health.

Failed catalog reindex remains `pending` until Express confirms success.

## Tests

- admin without TOTP blocked;
- valid/invalid/replay/rate-limit/recovery codes;
- role matrix per resource/action/field;
- empty/malformed IP allowlist fail-closed in production-like mode;
- spoofed forwarded header;
- localhost QA explicit allow;
- audit coverage/redaction;
- health dependency degradation;
- no secrets/PII metrics;
- PostHog consent/privacy regression;
- Payload endpoint routing vs Express 404 regression.

## Acceptance

- Admin нельзя использовать без 2FA по активной policy.
- Production-like empty allowlist не открывает `/admin`.
- Роли реально ограничены server-side.
- Monitoring отделяет outage от optional provider degradation.
- Нет второго источника operational truth.

## Проверки

```bash
cd client
npm run payload:generate
npm run type-check
npm run check:i18n
npm run test:analytics
npm run build
cd ../server
npm run type-check
npm run build
cd ..
npm run qa:static
npm run qa:api
npm run qa:e2e -- --grep "admin|TOTP|monitoring"
```

