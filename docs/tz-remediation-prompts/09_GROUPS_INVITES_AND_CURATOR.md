# Пакет 09 — группы, приглашения и куратор

## Готовый промпт

Применяй `01_GLOBAL_EXECUTION_CONTRACT.md`. Исправь модель групповой поездки: максимум 8 участников, приглашает только организатор, вход только по валидному invite, полный accept/decline/revoke/expire flow, роль куратора с доступом только к назначенным поездкам.

## Миграция

Зарезервирована `031_group_roles_curator_invites.sql`.

Сохрани существующие memberships/invites. Добавляй constraints/indexes совместимо с UUID/TEXT production baseline, не переписывай старые миграции.

## Role model

- `organizer`: ровно один на поездку; полный контроль участников/настроек.
- `member`: читает и изменяет разрешенные совместные разделы, не приглашает и не удаляет других.
- `curator`: отдельное назначение, не считается обычным участником/плательщиком, видит только assigned trips и разрешенные chat/route/budget read/advice actions.
- `outsider`: ничего.
- platform admin не получает автоматический пользовательский session-доступ к поездке через этот API.

Составь централизованную permission matrix и используй ее в server routes; не размазывай string comparisons.

## Лимит 8

- Считать owner + accepted members.
- Pending invites не должны позволять overbooking: политика reservation slots должна быть определена и атомарна.
- Рекомендуется считать active pending invites как занятые слоты до expiry/revoke.
- Accept использует transaction/row lock и повторно проверяет limit.
- Одновременные accept не создают девятого участника.
- Existing legacy >8 не удалять; пометить blocked-for-new-members и дать admin report.

## Invite lifecycle

- Organizer создает email/link invite с random hashed token.
- Raw token хранится только в ссылке, DB — hash.
- Invite привязан к trip, recipient email если указан, role/member only, expiresAt, createdBy.
- Status `pending|accepted|declined|revoked|expired`.
- Repeat create имеет понятную policy: reuse active или revoke/replace без дубликатов.
- Member route `/trips/:id/invite` должен быть forbidden.
- Удалить/закрыть небезопасный join-by-tripId без валидного invite.
- Accept после auth сохраняет intended redirect и проверяет normalized email для addressed invite.
- Пока реальная оплата исключена, доступ по принятому invite не зависит от фиктивного payment success; будущий entitlement gate оформляется только typed policy.
- Accept idempotent для того же пользователя.
- Decline не создает membership.
- Revoke/expire блокирует дальнейший вход.
- Organizer remove member; member leave; organizer не может «leave» без transfer/delete policy.
- Organizer может закрыть/архивировать группу: новые invite/мутации блокируются по документированной policy, история остается read-only и восстанавливается только authorized action.
- Все изменения audited и broadcast.

## Curator

- Назначается authorized admin/операционным workflow, не сам;
- explicit start/end/status;
- видит список только assigned active trips;
- может читать chat, route, calendar, budget summary в рамках ТЗ;
- write capabilities перечислить явно, по умолчанию advice/chat only;
- не видит profile security, friends, other trips, tokens, payment;
- removal немедленно отзывает access/WS subscriptions;
- curator messages visibly attributed.

## UI

- organizer: invite list, slots `n/8`, pending/accepted/declined/revoked, copy/revoke/resend;
- organizer: close/archive group с подтверждением и объяснением последствий;
- member: leave, но нет invite/remove buttons;
- invite landing: trip summary without sensitive details, accept/decline/error/expired;
- curator badge and read-only boundaries;
- disabled controls имеют explanation, но security не полагается на UI.

## Tests

- member cannot invite;
- outsider cannot join by trip ID;
- valid invite accept;
- wrong email, expired, revoked, reused token;
- accept/decline idempotency;
- two concurrent final-slot accepts → один success;
- pending reservation and expiry releases slot;
- organizer remove/member leave;
- close/archive group and blocked post-close mutations;
- WebSocket access revoked immediately;
- curator assigned/unassigned scope;
- curator cannot enumerate trips or access profile/security;
- legacy >8 preserved and blocked;
- invite redirect through password/email-code/OAuth bridge.

## Acceptance

- Невозможно попасть в поездку по одному `tripId`.
- Невозможно пригласить без organizer permission.
- Девятый участник невозможен даже при гонке.
- Curator access least-privilege и assignment-bound.
- Все lifecycle states видимы и persisted.
- Существующие legitimate memberships не потеряны.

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
npm run qa:e2e -- --grep "invite|member|curator"
```
