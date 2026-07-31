# Пакет 14 — профиль и тариф без реальной оплаты

## Цель

Доведи профиль до ТЗ; замени local-only/fake subscription на server entitlement model без платежей. Добавь plan definitions и manual entitlement events; не возвращай travel-preference clutter.

## Владение

- `ProfileScreen`, `profileStore`, `subscriptionStore` и server profile contract;
- auth-sensitive settings;
- tariff display/feature entitlement read model;
- account deletion/export tests.

Не реализовывать provider checkout, card form, webhook, invoice, commission, refund.

## Профиль

- имя/avatar/contact display;
- email change только через re-verification;
- password change требует current password/recent auth;
- forgot/reset password через email challenge имеет expiry, one-time consumption, rate limit и не раскрывает существование аккаунта;
- locale RU/EN/BE/ZH синхронизируется немедленно и persist server-side;
- notification/privacy/security settings;
- account data export;
- account deletion with confirmation/re-auth and documented retention;
- sessions/devices/revoke if supported current auth model;
- profile completion не возвращает удаленные product-preference поля.

## Tariff read model

Admin-managed plan definition:

- stable code, localized name/description;
- explicit feature flags/limits;
- `draft|published|archived`;
- display order;
- отсутствие checkout/provider fields;
- изменения audited и не переписывают задним числом выданный entitlement без explicit migration/action.

Допустимые состояния:

- `free`;
- `paid_manual|sponsored|escort` только если server/admin реально назначил entitlement;
- `startsAt`, `endsAt|null`, source, status.

Запрещено:

- localStorage как source of truth;
- автоматически выдавать paid после клика;
- fake transaction/history;
- показывать invoice/card;
- countdown без persisted end date;
- action-looking purchase button.

UI:

- показывает текущий тариф и фактический срок;
- если покупки недоступны: disabled «Оплата пока недоступна»;
- допустима «Связаться»/lead form, если она реально отправляется и имеет failure state;
- features отражают реальные capability flags;
- history показывает только реальные admin/entitlement events, иначе honest empty state.

В Payload/admin:

- content/admin может редактировать публичное описание согласно role matrix;
- только authorized admin выдает/отзывает manual/sponsored/escort entitlement;
- причина, actor, start/end обязательны;
- никакого поля «платеж успешен», суммы транзакции или invoice;
- billing/payment раздел показывает честное `не реализовано/недоступно` либо вообще скрыт, но не fake metrics.

## Auth/security

- Preserve two-layer Auth.js + Express session contract.
- transient `/auth/me`/profile `5xx` не logout;
- explicit `401/403/missing user 404` может revoke согласно contract;
- refresh rotation/replay не ломается;
- email/password change clears/revokes нужные sessions;
- no OAuth identifier/token in API;
- delete does not expose another cached account.

## Тесты

- profile load/save/reload;
- locale path preserved RU/EN/BE/ZH;
- email reverification;
- password current/invalid/rate limit;
- forgot/reset password valid/expired/replay/unknown email;
- transient provider failure;
- explicit auth rejection;
- free tariff no purchase action;
- admin-assigned entitlement dates;
- plan draft/publish/archive and capability enforcement;
- manual entitlement audit/authorization;
- expired entitlement falls back safely;
- no localStorage privilege escalation;
- account export scope;
- delete/re-auth and orphan checks;
- mobile/accessibility.

## Focused checks

```bash
npm run qa:api
npm run qa:e2e -- --grep "profile|tariff|account"
```
