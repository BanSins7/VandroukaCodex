# BELTRIP CMS Reliability + Cleanup Patch

Патч рассчитан на текущее состояние проекта после последних CMS/WebPay/sidebar-патчей.
Миграции БД не требуются.

## Исправлено

1. Dashboard и фильтр каталога используют один общий SQL-критерий «публикуемого фото».
2. При смене фильтра старые карточки скрываются на время нового запроса; отображается «Обновляем данные…».
3. Approve/reject/reset кандидатов фото и rollback текущего фото пишут admin audit с before/after snapshot.
4. Blog create/update/delete полностью пишутся в Payload audit.
5. SiteSettings стал фактическим singleton: после существующей записи create access закрывается.
6. Удалены старые экспериментальные sidebar-компоненты и их V11/V12 CSS.
7. Обновлены два устаревших QA-теста: удалённая плашка прав и новая схема размеров логотипа.
8. Роли сведены в client/src/admin/rolePolicy.ts. Ресурсы, nav, Payload content access и admin API используют общие role sets/policy.
9. «Всё время» больше не означает 3650 дней: PostgreSQL Dashboard и PostHog helper используют настоящий unbounded диапазон.
10. Добавлен qa/verify-admin-reliability.mjs и npm script qa:admin-reliability.

## После копирования файлов

Из корня проекта C:\vandrouka:

```powershell
.\APPLY_CLEANUP.ps1
cd C:\vandrouka\client
Get-NetTCPConnection -LocalPort 3000 -State Listen -ErrorAction SilentlyContinue | Where-Object { $_.OwningProcess -gt 0 } | ForEach-Object { Stop-Process -Id $_.OwningProcess -Force }
Remove-Item -Recurse -Force .next,.next-dev -ErrorAction SilentlyContinue
Remove-Item "src\app\(payload)\admin\importMap.js" -ErrorAction SilentlyContinue
npx payload generate:importmap
npm run dev
```

## QA

Из C:\vandrouka:

```powershell
node qa/verify-admin-cms-ux.mjs
node qa/verify-ui-cms-share-hotfix.mjs
node qa/verify-admin-reliability.mjs
node qa/verify-cms-hardening-backup.mjs
```

На собранном патче результаты: 20/20, 11/11, 13/13 и 33/33 соответственно.
