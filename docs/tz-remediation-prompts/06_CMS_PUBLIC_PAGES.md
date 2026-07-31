# Пакет 06 — публичные страницы из Payload CMS

## Цель

Подключи публичные страницы, FAQ и блог к Payload как источнику управляемого контента с безопасным localized fallback. Operational trip data в Payload не переносить.

## Владение

- `client/src/payload/**`;
- Payload collections/config/migrations;
- public page/FAQ Next routes и server data layer;
- cache/revalidation;
- public content E2E;
- docs admin/CMS.

Не менять operational PostgreSQL ownership: users/trips/routes/budget/chat/news/catalog остаются в `public`. Не менять landing визуально без необходимости.

## Контентная модель

### Pages

- stable slug;
- locale RU/EN/BE/ZH;
- title до 125 символов;
- rich body до 15 000 символов;
- optional illustration with alt/source/license;
- SEO title/description;
- status `draft|published|archived`;
- publishedAt;
- revision metadata;
- author/editor;
- preview token/state.

### FAQ

- stable ID/group/order;
- localized question/answer;
- draft/published;
- accessible accordion behavior.

### Blog

- localized title, slug, excerpt, rich body, cover attribution;
- author/editor, category/tags;
- draft/review/published/archived;
- publishedAt and stable pagination;
- не более 10 последних публикаций на странице с переходом к предыдущим;
- canonical URL/SEO;
- legacy blog copy сохраняется идемпотентно, без duplicate или удаления оригинала.

Добавь database constraints/validation и Payload access rules.

## Public rendering

- Только published revision.
- Явный locale resolution: URL locale > fallback policy.
- Никакого draft через обычный public API.
- Rich text проходит allowlist sanitation; scripts/iframes/event handlers запрещены.
- External links получают безопасные rel attributes.
- 404 для unknown/unpublished slug без утечки существования draft.
- Cache invalidation после publish/unpublish.
- При CMS outage показывать заранее утвержденный статический fallback только для обязательных legal/support страниц; не показывать stale draft.

## Admin behavior

- content-manager: create/edit/preview/publish Pages/FAQ/blog;
- moderator: read/review без управления admin accounts;
- admin согласно текущей role matrix;
- superadmin управляет аккаунтами;
- audit trail publish/unpublish/delete;
- preview URL имеет short-lived signed token;
- destructive delete предпочтительно archive; hard delete только superadmin и при отсутствии ссылок.

## Миграции

Использовать штатные Payload migrations, `push: false` production contract не менять. Проверить empty CMS schema и legacy pushed schema. Не запускать production migration.

## Тесты

1. Create draft; public 404, preview visible authorized.
2. Publish RU/EN; correct locale.
3. Missing BE/ZH follows documented fallback and labels language.
4. XSS payload sanitized.
5. Invalid lengths rejected.
6. Publish invalidates cache.
7. Unpublish returns safe 404.
8. Role matrix and audit records.
9. CMS outage fallback.
10. Existing static links and localized routes не ломаются.
11. SEO metadata/heading order/accessibility.
12. Blog last-10 pagination, legacy migration idempotency, draft exclusion.

## Focused checks

```bash
cd client
npm run payload:generate
npm run test:analytics
cd ..
npm run qa:e2e -- --grep "CMS|FAQ|public page"
```
