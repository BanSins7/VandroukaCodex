import type { MigrateDownArgs, MigrateUpArgs } from "@payloadcms/db-postgres";
import { sql } from "@payloadcms/db-postgres";

export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
    UPDATE "cms"."site_links"
       SET "status" = 'draft', "updated_at" = now()
     WHERE "zone" IN ('footer-product', 'footer-company')
       AND "status" = 'published';
  `);
}

export async function down(_args: MigrateDownArgs): Promise<void> {
  // Intentionally no automatic rollback: obsolete footer links are preserved as drafts.
}
