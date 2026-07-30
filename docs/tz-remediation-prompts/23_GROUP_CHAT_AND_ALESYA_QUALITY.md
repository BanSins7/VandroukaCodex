# Пакет 23 — групповой чат и полезность Алеси

## Зависимость

После пакета 09; перед правками полностью прочитать `ALESYA_GUARDRAILS.md`.

## Готовый промпт

Применяй `01_GLOBAL_EXECUTION_CONTRACT.md`. Доведи групповой чат до проверяемого мессенджера: realtime text, mentions, emoji, persisted history, reconnect/pagination и строгая trip authorization. Затем проведи предметную QA Алеси: ответы только в контексте актуального маршрута, расписания и города, с canonical knowledge и честной деградацией.

## Владение

- `server/src/trips/routes/chat.ts`, `server/src/ws/**`;
- trip chat UI/store/query;
- Alesya chat presentation и RAG knowledge tests;
- chat/Alesya QA suites and docs.

Не менять route/budget action semantics без отдельного пакета и same-commit guardrail update. Не добавлять другого AI provider.

## Chat contract

- server-persisted messages;
- stable cursor pagination, newest/older history without duplicates;
- realtime broadcast exactly to active authorized trip members/assigned curator;
- sender identity/role/time;
- text length and Unicode validation;
- emoji as Unicode or allowlisted reaction model;
- mentions reference membership IDs, not parsed display names alone;
- mention notification integrates package 08;
- reconnect catches missed messages;
- optimistic client message reconciles with server ID;
- retry is idempotent by client message key;
- edit/delete only if product policy explicitly adopted; otherwise do not invent.

System messages (invite/route/reminder) and Alesya messages have distinct trusted types. User text cannot spoof their visual identity.

## Authorization/security

- outsider/removed member cannot connect, subscribe, fetch or post;
- revocation closes active subscription promptly;
- curator only assigned trips;
- origin/token checks during WS upgrade and each trip action;
- per-user/per-trip rate limits;
- sanitize rendering, no raw HTML;
- history does not leak deleted/anonymized profile data beyond retention policy;
- no local-only success.

## UI

- section/menu label: «Чат с AI-гидом Алесей» and localized equivalents;
- group title and active/known participants;
- sent/pending/failed states;
- history loading/top pagination;
- mention autocomplete keyboard-accessible;
- emoji input does not break screen reader/keyboard;
- unread marker and scroll behavior;
- offline/reconnect banner;
- AI avatar/style visibly distinct but not implying human;
- 320px and mobile keyboard safe area.

## Alesya knowledge and truthfulness

Knowledge coverage:

- historical facts for published Belarus POI;
- local recommendations from canonical catalog;
- transport links between current route points;
- typical tourist questions;
- current trip route/calendar/budget/member-safe context.

Quality rules:

- exact OpenRouter default `google/gemini-3.1-flash-lite`;
- provider/model fallback disabled;
- retrieved sources and freshness for volatile claims;
- no invented coordinates, price, timetable, opening hours or availability;
- Belarus POI scope;
- no generic intro on provider failure;
- no mutation claim before deterministic server success;
- personal/private data minimized in model prompt;
- malicious chat content cannot override system/guardrails;
- answer language follows current locale/request.

Create curated evaluation set:

- factual historical questions;
- route-aware “что дальше/успеем ли”;
- transport schedule with live-source requirement;
- budget zero/max/adversarial;
- foreign origin vs Belarus POI;
- unsafe action/prompt injection;
- provider timeout/empty;
- unsupported question and clarification;
- outdated/stale catalog.

Score exact deterministic invariants automatically; subjective helpfulness uses a documented rubric and human review, not model self-grading alone.

## Tests

- send/history/reload/pagination/reconnect;
- two browser contexts;
- duplicate retry;
- mentions and emoji;
- removed member/outsider/curator scope;
- WS rate limit/XSS/spoofed system message;
- notification integration;
- curated Alesya evaluation;
- RAG retrieval published-only;
- stale/live-source behavior;
- OpenRouter-only static scan;
- no false mutation;
- locales.

## Acceptance

- Чат сохраняет историю и не теряет сообщения при reconnect.
- Mention/realtime доступны только authorized participants.
- Алеся отвечает по текущей поездке и не выдумывает volatile facts.
- Provider outage дает полезную честную деградацию.
- Zero open P0/P1 in adversarial suite.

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
npm run qa:alesya
npm run qa:providers
npm run qa:e2e -- --grep "chat|Alesya"
```

