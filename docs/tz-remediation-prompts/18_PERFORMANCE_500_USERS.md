# Пакет 18 — нагрузка до 500 зарегистрированных пользователей

## Готовый промпт

Применяй `01_GLOBAL_EXECUTION_CONTRACT.md`. Создай воспроизводимый локальный/staging-ready performance test plan и suite, подтверждающий работу при 500 зарегистрированных пользователях. Это не означает 500 браузеров и не разрешает нагрузку на production.

## Владение

- `qa/performance/**`;
- load tool config/scripts;
- deterministic account/token provisioning for isolated QA;
- metrics/report templates;
- performance-only test seams with secure defaults.

Не оптимизируй вслепую до baseline. Не меняй функциональный contract ради цифры.

## Нагрузочные профили

Запиши resource envelope теста и отдельно сравни с минимумом ТЗ: CPU 2 ГГц, RAM 6 ГБ, disk 60 ГБ, network 100 Мбит/с. Результат на более мощной машине не считается прямым доказательством: используй container/resource limits или staging-like профиль, но не production.

### Baseline

- 50 concurrent users, 10 минут.

### Target

- 500 registered users;
- realistic ramp-up, например 0→100→300→500;
- steady 20–30 минут;
- mix active/idle согласно сценарию;
- graceful ramp-down.

### Spike/soak

- краткий spike до 500;
- отдельный longer lower-intensity soak для leaks, если ресурсы позволяют.

## User journey mix

Пример, скорректировать по реальной аналитике:

- auth refresh/me;
- trips list/workspace load;
- catalog search/filter;
- route/calendar read;
- budget read/write;
- chat send/read + WebSocket;
- invite accept small share;
- notification list/read;
- public CMS/events;
- admin не включать в общий массовый traffic.

Writes используют разные deterministic users/trips, чтобы не тестировать только lock contention одного row. Отдельно добавить hot-trip сценарий до 8 участников.

## Метрики

- request rate;
- p50/p95/p99;
- error rate по endpoint/status;
- timeouts;
- WebSocket connect/message latency/disconnect;
- event loop lag;
- CPU/RSS/GC;
- DB pool wait, active/idle, slow queries, locks;
- cache/provider calls;
- notification/outbox lag.

Никаких email/user IDs в labels.

## Начальные thresholds

Зафиксировать и обосновать после baseline:

- health/read p95 ориентир <500ms локально при target profile;
- bounded complex route/catalog p95 отдельный порог;
- write p95 <1s, если provider-independent;
- error rate <1%, auth/validation expected отделены;
- 0 data-corruption/orphan;
- 0 process crash/OOM;
- WS delivery p95 согласованный порог;
- DB pool не исчерпан устойчиво.

Не подгонять thresholds после failure без root-cause note.

## Provider isolation

- внешний OpenRouter/maps/search не атаковать 500 users;
- использовать contract fakes/cache для base load;
- отдельный small provider smoke;
- измерять provider-bound endpoint как degraded behavior и circuit/timeout, не throughput чужого API.

## Тестовые данные и безопасность

- только isolated QA DB;
- tokens generated securely and removed from reports;
- unique run ID;
- bounded cleanup;
- preflight hard-refuses public hostname/IP;
- resource guard, stop on error/CPU/memory danger;
- no arbitrary sleep to hide race.

## Оптимизация

После baseline:

1. Найти top bottleneck evidence.
2. Исправить query/index/N+1/cache/payload size.
3. Добавить regression test.
4. Повторить тот же профиль.
5. Сравнить before/after report.

Каждый новый DB index проверяется на write cost и query plan.

## Acceptance

- Target profile 500 пользователей завершается без crash/data corruption.
- Thresholds пройдены либо есть честный P1 с evidence; не объявлять ready при P1.
- WebSocket hot-trip работает.
- DB pool и memory восстанавливаются после ramp-down.
- Report воспроизводим: SHA, env resources, dataset, profile, results.
- Production не затрагивался.

## Команды

Добавь/используй:

```bash
npm run qa:perf:preflight
npm run qa:perf:baseline
npm run qa:perf:500
npm run qa:perf:report
npm run qa:integrity
```
