# Пакет 24 — аналитика, контакты и поддержка

## Готовый промпт

Применяй `01_GLOBAL_EXECUTION_CONTRACT.md`. Доведи текущую PostHog/admin аналитику до честных проверяемых показателей и создай полный путь обращения в поддержку: публичные контакты/форма → persisted ticket → role-limited admin queue → ответ/закрытие. Не добавляй fake revenue/payment metrics.

## Владение

- current analytics taxonomy/PostHog/admin dashboard;
- `server/src/routes/contact.ts` и support domain;
- public contact/support UI;
- admin support queue;
- privacy/tests/docs.

Если требуется migration, интегратор назначает первый свободный номер после `034`; не занимай номер до проверки актуального дерева.

## Аналитика

Показывать только метрики с реальным источником и определением:

- consent-qualified active users/sessions;
- registration/auth funnel;
- trip created/completed;
- guest planner → confirmed import;
- invitation sent/accepted/declined;
- route/calendar/budget/chat actions;
- provider errors/degradation;
- content/catalog/event engagement;
- support ticket volumes/status;
- performance/technical metrics — отдельно от product analytics.

Запрещено:

- fake subscriptions/revenue/flag counts;
- выводить payment conversion;
- считать server logs без consent как PostHog user analytics;
- PII in event properties;
- `POSTHOG_PERSONAL_API_KEY` в browser;
- high-cardinality raw trip/message IDs.

Для каждой dashboard card зафиксировать formula, source, time window, timezone, empty/error semantics. `0` и «нет данных/provider unavailable» различаются.

## Contact/support

Public contacts:

- approved company contact data из CMS/config;
- accessible mail/phone/link;
- contact form: category, name, reply email, subject, message, consent;
- optional authenticated user/trip reference только server-derived.

Ticket:

- stable ID/public receipt code;
- requester/contact;
- category/priority derived safely;
- status `new|in_progress|waiting_user|resolved|closed|spam`;
- assignee/admin role;
- messages/audit;
- created/updated/resolved timestamps;
- retention and deletion/anonymization policy.

Email transport:

- acknowledgement to requester;
- notification to configured support recipient;
- recipient never substituted with sender identity;
- failure falls through configured transports and leaves ticket persisted/retriable;
- no temporary auth bypass.

## Abuse/privacy

- validation/size/sanitization;
- rate limit/honeypot;
- no attachment unless upload package security reused;
- no email enumeration;
- PII redacted from logs/analytics;
- role-limited queue;
- export/delete handling;
- no support agent access to unrelated trips/profile security.

## Partner/sponsored boundary

Если показываются partner/sponsored materials:

- explicit label;
- published CMS record and date;
- organic catalog ranking остается отдельным;
- referral click может измеряться только consent-safe;
- commission amount/settlement/payment не реализуются и не симулируются.

## Tests

- analytics consent on/off;
- formulas with known fixtures;
- no-data vs provider error;
- no PII/server key in bundle;
- valid/invalid/rate-limited contact;
- ticket persists when email fails;
- correct recipients;
- admin role matrix/status/audit;
- outsider cannot read ticket;
- account delete/retention;
- sponsored label/organic separation;
- RU/EN/BE/ZH contact page;
- mobile/a11y.

## Acceptance

- Каждая цифра admin dashboard объяснима и воспроизводима.
- Нет revenue/payment fiction.
- Обращение не теряется при сбое почты.
- Support видит только необходимое.
- Пользователь получает честный receipt/status channel.
- Есть русскоязычный operator runbook и checklist инструктажа для admin/content/support по security/privacy.
- Production не затронут.

## Проверки

```bash
cd client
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
npm run qa:e2e -- --grep "analytics|contact|support"
```
