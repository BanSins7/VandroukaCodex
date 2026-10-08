BELTRIP news/admin hotfix

Исправлено:
1. Рекомендуемая новость больше не использует горы из Unsplash — фон берётся из самой статьи.
2. Первая (рекомендуемая) статья не дублируется в «Последних обновлениях».
3. Новости в dashboard теперь берутся из того же canonical source, что и /article:
   src/landing/data/articles.ts + localizeArticle.
4. Детальная новость в dashboard рендерит исходные paragraph/header/list/image блоки статьи.
5. Текст статьи на тёмной dashboard-теме стал читаемым.
6. /admin/login переписывается на standalone Next route, который использует тот же
   Payload login API, но не зависит от падающего Payload RootPage при рендере логина.

Проверка:
node qa/verify-news-admin-hotfix.mjs
npm --prefix client run type-check
node qa/run-production-static.mjs
git diff --check
