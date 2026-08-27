# BELTRIP / Вандроўка — CMS + Backup Full Fix V2 (без 2FA)

Дата: 25.08.2026

Этот overlay накладывается **в корень проекта** (`C:\vandrouka`) с заменой файлов.
После наложения обязательно запустить `APPLY_FULL_FIX_DELETIONS.ps1`: он удаляет retired Payload-файлы и полностью удаляет 2FA/TOTP-код, если он остался после предыдущего V1 overlay.

## Что исправлено

- устранён конфликт публичного CMS endpoint `/api/pages/[slug]` с Payload API; публичная выдача перенесена на `/api/cms/pages/[slug]`;
- `ADMIN_ALLOWED_IPS` применяется не только к `/admin`, но и к Payload/admin API;
- **2FA/TOTP полностью удалена по решению проекта**: нет middleware gate, TOTP полей в Payload config/types, UI, API endpoints, cookie/encryption helpers и env-переменных; новая Payload migration `20260825_120000_remove_legacy_2fa` удаляет оставшиеся legacy-колонки из `cms.admin_users`;
- исправлена нормализация partial PATCH в Pages / Page Blocks / Blog, чтобы изменение одного поля не повреждало slug/page key/reading time;
- усилена проверка Media и Events перед публикацией, включая права на фотографии и базовую валидность дат;
- CMS URL проходят allowlist/normalization вместо небезопасных `javascript:`/protocol-relative значений;
- production Payload требует реальный `PAYLOAD_SECRET` и `DATABASE_URL`;
- добавлен `public.admin_audit_log` (server migration 053);
- добавлен ежедневный PostgreSQL backup с retention 30 дней, SHA-256, manifest и проверкой `pg_restore --list`;
- данные RAG (`public.knowledge_chunks`) исключаются из backup, остальные схемы БД, включая `public` и `cms`, сохраняются;
- production backup поддерживает обязательную offsite-копию;
- deploy делает verified backup перед SQL migrations;
- исправлен Windows PowerShell helper `scripts/backup-local-db.ps1`: `pg_restore --list` теперь сначала дочитывается целиком, поэтому `Select-Object -First` больше не обрывает native pipe и не даёт ложный `exit code -1`.

## Локальное применение

```powershell
cd C:\vandrouka
powershell -ExecutionPolicy Bypass -File .\APPLY_FULL_FIX_DELETIONS.ps1
powershell -ExecutionPolicy Bypass -File .\scripts\backup-local-db.ps1
```

Успешный backup создаёт три файла в:

```text
C:\vandrouka\backups\postgres
```

- `vandrouka_<UTC>.dump`
- `vandrouka_<UTC>.sha256`
- `vandrouka_<UTC>.json`

Затем:

```powershell
cd C:\vandrouka\server
npm run type-check
npm run migrate

cd C:\vandrouka\client
npm run type-check
npm run payload:migrate
npm run build
```

## Production backup

По умолчанию серверный backup каталог:

```text
/var/backups/vandrouka/postgres
```

Рекомендуемые production env:

```env
DB_BACKUP_RETENTION_DAYS=30
DB_BACKUP_EXCLUDE_TABLE_DATA=public.knowledge_chunks
DB_BACKUP_OFFSITE_DIR=/mnt/vandrouka-offsite
DB_BACKUP_REQUIRE_OFFSITE=true
```

`DB_BACKUP_OFFSITE_DIR` должен находиться на отдельном физическом/cloud storage, а не просто в другой папке того же VPS.

## Admin security

2FA не используется. Для production остаётся обязательный IP allowlist:

```env
ADMIN_ALLOWED_IPS=203.0.113.10,198.51.100.0/24
```

Если `ADMIN_ALLOWED_IPS` пуст в production, Admin UI и Payload/admin API закрыты (`403`).
