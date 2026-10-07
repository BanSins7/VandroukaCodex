import type { MigrateDownArgs, MigrateUpArgs } from "@payloadcms/db-postgres";
import { sql } from "@payloadcms/db-postgres";

// Payload's current auth runtime reads reset_password_requested_at from auth
// collections. Older BELTRIP databases were created before that auth column was
// part of the generated schema, so explicit migrations must add it.
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
    ALTER TABLE IF EXISTS "cms"."admin_users"
      ADD COLUMN IF NOT EXISTS "reset_password_requested_at" timestamptz;
  `);
}

export async function down(_args: MigrateDownArgs): Promise<void> {
  // Forward-only compatibility migration. Dropping this column while the
  // current Payload auth runtime is installed would make admin authentication
  // fail again, so rollback is intentionally handled by the deploy DB snapshot.
}
