import { MigrateUpArgs, MigrateDownArgs, sql } from "@payloadcms/db-postgres";

// Additive only. Existing posts remain in Russian; no material is translated or rewritten.
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
    DO $$ BEGIN
      CREATE TYPE "cms"."enum_blog_posts_source_locale" AS ENUM ('ru','be','en','zh');
    EXCEPTION WHEN duplicate_object THEN null;
    END $$;
    ALTER TABLE "cms"."blog_posts"
      ADD COLUMN IF NOT EXISTS "source_locale" "cms"."enum_blog_posts_source_locale" DEFAULT 'ru' NOT NULL,
      ADD COLUMN IF NOT EXISTS "translations" jsonb;
  `);
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
    ALTER TABLE "cms"."blog_posts" DROP COLUMN IF EXISTS "translations";
    ALTER TABLE "cms"."blog_posts" DROP COLUMN IF EXISTS "source_locale";
    DROP TYPE IF EXISTS "cms"."enum_blog_posts_source_locale";
  `);
}
