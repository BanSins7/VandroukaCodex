# Пакет 20 — финальная интеграция и E2E-приемка

## Предусловие

Запускать только после слияния всех принятых предметных пакетов `03`–`19` и `22`–`24` в актуальную ветку. Это не production deploy.

## Готовый промпт

Применяй `01_GLOBAL_EXECUTION_CONTRACT.md`. Выступи release integrator: проверь, что независимо разработанные пакеты образуют одну согласованную систему, устрани только интеграционные дефекты, запусти полную локальную приемку и создай evidence-based отчет. Не добавляй новую продуктовую функцию во время финального прогона.

## 1. Baseline и конфликт-аудит

1. Обнови `origin/deploy`, запиши SHA и список merged package commits.
2. Проверь migration directory:
   - уникальные номера;
   - порядок `029..034` и последующих;
   - empty-schema run;
   - current-schema compatibility;
   - migration status.
3. Повторно прочитай `AGENTS.md` и `ALESYA_GUARDRAILS.md`.
4. Сравни contracts:
   - role matrix;
   - locale keys/types;
   - trip/member IDs;
   - activity → route/calendar/budget;
   - transport → budget/export;
   - notification source/deep link;
   - share/export privacy;
   - admin queues/monitoring.
5. Найди duplicate DTOs, competing stores, stale endpoints и compatibility adapters.

## 2. Полный data-flow

Проверь:

```text
guest draft
  → auth/import
  → trip + organizer membership
  → invite/member/curator
  → activities with attribution
  → participant transport
  → route + calendar
  → reminders
  → individual/shared budget
  → chat/realtime
  → export/share/QR
  → admin moderation/monitoring
```

На каждом переходе:

- server persistence;
- authorization;
- idempotency;
- refresh/reload;
- two-browser broadcast;
- error/retry;
- audit;
- no duplicate/orphan.

## 3. Обязательные E2E journeys

### A. Anonymous → organizer

- landing clearly exposes published POI and planner CTA;
- all public navigation destinations open;
- RU guest form;
- foreign departure;
- пять Belarus POI;
- provider degraded branch;
- save → auth;
- password/email-code flow;
- confirm import once;
- reload trip.

### B. Group

- organizer invites final allowed slots;
- wrong recipient cannot accept;
- member accepts/declines;
- concurrent final-slot race;
- member cannot invite;
- outsider cannot enumerate/join;
- organizer removes member;
- curator assigned/unassigned and access revoked.

### C. Collaborative planning

- member adds activity;
- organizer reorders;
- attribution preserved;
- conflict handled;
- route/calendar sync;
- second browser sees one broadcast.

### D. Participant logistics

- different origins/modes;
- foreign departure, Belarus POI;
- map legend/lines;
- provider stale/timeout;
- no domestic flight/default booking illusion.

### E. Budget

- estimates from sources;
- per-person allocations;
- exact rounding;
- organizer total;
- source update/delete;
- zero/max budget;
- Alesya attempts to exceed budget rejected.

### F. Reminder

- fake clock 24h/1h;
- update/delete event;
- worker duplicate/restart;
- email/push failure but in-app delivered;
- removed member no longer receives.

### G. Export/share

- regenerate snapshot;
- PDF/XLSX/QR content;
- no formula injection/PII;
- read-only anonymous view;
- revoke/expire and cache invalidation.

### H. CMS/supplier/events

- submit two forms;
- files/consent;
- content-manager reviews;
- publish only approved;
- public localized page/FAQ/event;
- CMS outage fallback.

### I. Profile/admin/security

- locale switch/current localized route;
- password/email/session flows;
- free tariff honest disabled payment;
- admin TOTP/IP/roles/audit;
- monitoring degradation.

### J. Chat/Alesya/support/analytics

- mention/emoji/history/reconnect in two contexts;
- removed member loses WS/history access;
- Alesya curated factual/route/live/adversarial set;
- contact ticket survives email failure;
- support role queue/audit;
- analytics consent/no-data/provider-error and known-fixture formulas.

## 4. Browser/viewports/locales

Полные critical journeys:

- Chromium RU/EN;
- Firefox RU;
- WebKit EN;
- BE/ZH smoke.

Viewports:

- 1440x900;
- 1024x768;
- 390x844;
- 360x800;
- 320x568 boundary.

Проверить console errors, failed requests, hydration warnings, horizontal overflow, keyboard, focus, landmarks and accessible names.

## 5. Полный автоматический шлюз

В изолированной QA-среде:

```bash
npm run qa:env:up
npm run qa:fixtures

cd client
npm run type-check
npm run check:i18n
npm run lint
npm run test:analytics
npm run test:alesya
npm run build

cd ../server
npm run type-check
npm run catalog:validate
npm run build

cd ..
npm run qa:static
npm run qa:api
npm run qa:alesya
npm run qa:providers
npm run qa:e2e
npm run qa:integrity
npm run qa:backup
npm run qa:backup:verify
npm run qa:restore-drill
npm run qa:perf:baseline
npm run qa:perf:500
npm run qa:artifacts:check
```

Если package 03 выбрал другие имена, используй фактические эквиваленты и обнови этот документ.

## 6. Failure injection

- PostgreSQL restart/temporary unavailable;
- OpenRouter timeout/empty/quota error;
- maps/live service timeout;
- mail/push failure;
- WebSocket disconnect/reconnect;
- duplicate request/idempotency;
- stale revision;
- revoked session/invite/share;
- CMS unavailable;
- corrupted backup.

Ни один failure не должен приводить к fake success, auth bypass, cross-user data или orphan.

## 7. Финальный отчет

Создай `QA_RELEASE_REPORT_<YYYY-MM-DD>.md` и machine-readable JSON:

- SHA/branch/environment;
- requirement matrix с pass/fail/blocked;
- команды, duration, exit codes;
- browser matrix;
- performance summary;
- restore RPO/RTO;
- security findings;
- screenshots/traces links;
- skipped and exact reasons;
- open defects with severity/owner/repro;
- explicit statement: payment excluded, production not deployed.

## Release-candidate gate

Можно назвать локальным release candidate только если:

- zero P0/P1;
- все обязательные suites pass;
- no unexplained skip;
- migration empty/current pass;
- restore drill pass;
- 500-user target pass;
- RU/EN and responsive pass;
- BE/ZH smoke pass;
- traceability has evidence for every in-scope requirement;
- landing/chat/analytics/support packages have independent evidence;
- payment — единственное явно исключенное требование;
- production не затронут.
