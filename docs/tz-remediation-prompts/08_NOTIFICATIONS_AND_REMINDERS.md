# Пакет 08 — уведомления и напоминания 24ч/1ч

## Готовый промпт

Применяй `01_GLOBAL_EXECUTION_CONTRACT.md`. Реализуй серверный центр уведомлений и идемпотентные напоминания о событиях поездки за 24 часа и 1 час. Каналы по ТЗ: запись/обновление календаря, системное сообщение во встроенном чате и push через adapter; in-app центр обязателен, email допустим как дополнительный канал. Не полагайся на открытый браузер.

## Миграция

Зарезервирована `029_notifications.sql`.

Нужны сущности:

- notification;
- delivery attempt/outbox;
- user channel preference;
- reminder schedule/deduplication key;
- read/readAt;
- source type/id;
- localized template key + versioned safe parameters.

Не хранить готовый HTML с непроверенным user input.

## Владение

- server notification scheduler/outbox/API;
- Next notification center/badge/preferences;
- calendar hooks, создающие/обновляющие reminder schedule;
- fake email/push adapters and QA.

Не менять семантику календаря или Alesya кроме безопасной публикации domain event после подтвержденной мутации.

## Доставка

- Изменение calendar event пересчитывает pending reminders.
- Удаление отменяет pending.
- Если событие создано менее чем за 24ч, создать только релевантные будущие reminders.
- Если уже менее часа — отправить одно «скоро» по документированной политике, без задним числом двух сообщений.
- Timezone хранится/считается однозначно.
- Worker безопасен при двух экземплярах: lock/claim, unique dedupe key.
- At-least-once transport + exactly-once user-visible semantic through dedupe.
- Exponential bounded retry; permanent failure виден в admin/monitoring.
- In-app notification сохраняется независимо от email/push failure.
- Calendar delivery использует корректный `.ics`/calendar contract или явный provider adapter; повторное изменение обновляет одно событие, а не плодит копии.
- Chat reminder — специальное system notification, не сообщение от участника и не ложный ответ Алеси; оно persist server-side и broadcast.
- Удаленный trip/member больше не получает будущие trip notifications.

## Preferences

- channel-level calendar/chat/in-app/email/push;
- category-level trip reminders/invites/chat/system;
- mandatory security notices нельзя отключить тем же switch;
- timezone/locale пользователя;
- sensible defaults and consent;
- change audit for sensitive preferences.

Push не должен считаться работающим без реального registered endpoint adapter. Если browser push infrastructure отсутствует, реализуй typed disabled state и fake adapter tests; не показывай «push включен» без subscription.

## API/UI

- paginated list, unread count, mark one/all read;
- server authorization only current recipient;
- realtime badge via existing WS;
- deep link строго allowlisted route;
- deleted source opens neutral state;
- optimistic read может откатиться при failure;
- accessible list/live region without notification spam.

## Tests

1. 24h and 1h schedule with fake clock.
2. Create/update/delete/reorder calendar.
3. Timezone/DST-adjacent cases.
4. Duplicate worker and retry.
5. User removed from trip.
6. Preference off per channel/category.
7. Email/push fail but in-app exists.
8. Read authorization and pagination.
9. Safe deep links; no open redirect/XSS.
10. Two browser contexts receive unread update.
11. No notifications after trip deletion.
12. Localization snapshot RU/EN/BE/ZH.
13. Calendar event create/update/cancel idempotency.
14. Chat system reminder attribution/history.

## Acceptance

- Reminders возникают из persisted calendar, а не client timer.
- 24ч/1ч не дублируются при рестарте worker.
- In-app центр работает полностью.
- Calendar/chat/email/push честно отражают readiness.
- Уведомления не утекают бывшим участникам или outsider.
- Scheduler имеет локальную one-shot/test команду, но production cron/deploy в этом пакете не настраивается.

## Проверки

```bash
cd server
npm run type-check
npm run build
cd ../client
npm run type-check
npm run check:i18n
npm run lint
npm run build
cd ..
npm run qa:static
npm run qa:api
npm run qa:e2e -- --grep "notification|reminder"
```
