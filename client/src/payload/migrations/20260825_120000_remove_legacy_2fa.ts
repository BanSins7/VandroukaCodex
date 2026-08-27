import { MigrateDownArgs, MigrateUpArgs, sql } from '@payloadcms/db-postgres'

// 2FA/TOTP was intentionally removed from BELTRIP Admin.
// Historical migrations are left immutable; this forward migration removes the
// now-unused columns from both upgraded and fresh databases after the full chain runs.
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
    ALTER TABLE IF EXISTS "cms"."admin_users"
      DROP COLUMN IF EXISTS "totp_enabled",
      DROP COLUMN IF EXISTS "totp_secret";
  `)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
    ALTER TABLE IF EXISTS "cms"."admin_users"
      ADD COLUMN IF NOT EXISTS "totp_enabled" boolean DEFAULT false,
      ADD COLUMN IF NOT EXISTS "totp_secret" varchar;
  `)
}
