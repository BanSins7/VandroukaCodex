import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
    DO $$ BEGIN
      CREATE TYPE "cms"."enum_pages_status" AS ENUM('draft', 'published');
    EXCEPTION
      WHEN duplicate_object THEN null;
    END $$;
    ALTER TABLE "cms"."pages"
      ADD COLUMN IF NOT EXISTS "status" "cms"."enum_pages_status" DEFAULT 'draft' NOT NULL,
      ADD COLUMN IF NOT EXISTS "meta_title" varchar;
    UPDATE "cms"."pages" SET "status" = 'published';
    ALTER TABLE "cms"."pages" ALTER COLUMN "status" SET DEFAULT 'draft';

    UPDATE "cms"."pages"
    SET
      "title" = replace(replace(replace("title", 'Vandrouka', 'BELTRIP'), 'Вандроука', 'BELTRIP'), 'Вандроўка', 'BELTRIP'),
      "subtitle" = CASE WHEN "subtitle" IS NULL THEN NULL ELSE replace(replace(replace("subtitle", 'Vandrouka', 'BELTRIP'), 'Вандроука', 'BELTRIP'), 'Вандроўка', 'BELTRIP') END,
      "meta_title" = CASE WHEN "meta_title" IS NULL THEN NULL ELSE replace(replace(replace("meta_title", 'Vandrouka', 'BELTRIP'), 'Вандроука', 'BELTRIP'), 'Вандроўка', 'BELTRIP') END,
      "meta_description" = CASE WHEN "meta_description" IS NULL THEN NULL ELSE replace(replace(replace("meta_description", 'Vandrouka', 'BELTRIP'), 'Вандроука', 'BELTRIP'), 'Вандроўка', 'BELTRIP') END,
      "body" = CASE WHEN "body" IS NULL THEN NULL ELSE replace(replace(replace("body"::text, 'Vandrouka', 'BELTRIP'), 'Вандроука', 'BELTRIP'), 'Вандроўка', 'BELTRIP')::jsonb END;
  `)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
    ALTER TABLE "cms"."pages" DROP COLUMN IF EXISTS "meta_title";
    ALTER TABLE "cms"."pages" DROP COLUMN IF EXISTS "status";
    DROP TYPE IF EXISTS "cms"."enum_pages_status";
  `)
}
