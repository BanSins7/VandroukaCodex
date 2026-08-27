import { MigrateDownArgs, MigrateUpArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
    DO $$ BEGIN
      CREATE TYPE "cms"."enum_page_blocks_status" AS ENUM('draft', 'published');
    EXCEPTION WHEN duplicate_object THEN null;
    END $$;
    DO $$ BEGIN
      CREATE TYPE "cms"."enum_page_blocks_locale" AS ENUM('ru', 'be', 'en', 'zh');
    EXCEPTION WHEN duplicate_object THEN null;
    END $$;
    DO $$ BEGIN
      CREATE TYPE "cms"."enum_page_blocks_kind" AS ENUM('section', 'callout', 'image', 'cta', 'faq');
    EXCEPTION WHEN duplicate_object THEN null;
    END $$;

    CREATE TABLE IF NOT EXISTS "cms"."page_blocks" (
      "id" serial PRIMARY KEY NOT NULL,
      "status" "cms"."enum_page_blocks_status" DEFAULT 'draft' NOT NULL,
      "page_slug" varchar NOT NULL,
      "locale" "cms"."enum_page_blocks_locale" DEFAULT 'ru' NOT NULL,
      "position" numeric DEFAULT 0 NOT NULL,
      "kind" "cms"."enum_page_blocks_kind" DEFAULT 'section' NOT NULL,
      "eyebrow" varchar,
      "title" varchar,
      "body" jsonb,
      "media_slot" varchar,
      "cta_label" varchar,
      "cta_href" varchar,
      "cta_external" boolean DEFAULT false,
      "updated_by" varchar,
      "updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
      "created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
    );

    CREATE INDEX IF NOT EXISTS "page_blocks_page_slug_idx" ON "cms"."page_blocks" USING btree ("page_slug");
    CREATE INDEX IF NOT EXISTS "page_blocks_page_locale_position_idx" ON "cms"."page_blocks" USING btree ("page_slug", "locale", "position");
    CREATE INDEX IF NOT EXISTS "page_blocks_updated_at_idx" ON "cms"."page_blocks" USING btree ("updated_at");
    CREATE INDEX IF NOT EXISTS "page_blocks_created_at_idx" ON "cms"."page_blocks" USING btree ("created_at");

    ALTER TABLE "cms"."payload_locked_documents_rels"
      ADD COLUMN IF NOT EXISTS "page_blocks_id" integer;

    DO $$ BEGIN
      ALTER TABLE "cms"."payload_locked_documents_rels"
        ADD CONSTRAINT "payload_locked_documents_rels_page_blocks_fk"
        FOREIGN KEY ("page_blocks_id") REFERENCES "cms"."page_blocks"("id") ON DELETE cascade ON UPDATE no action;
    EXCEPTION WHEN duplicate_object THEN null;
    END $$;

    CREATE INDEX IF NOT EXISTS "payload_locked_documents_rels_page_blocks_id_idx"
      ON "cms"."payload_locked_documents_rels" USING btree ("page_blocks_id");
  `)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
    ALTER TABLE "cms"."payload_locked_documents_rels"
      DROP CONSTRAINT IF EXISTS "payload_locked_documents_rels_page_blocks_fk";
    DROP INDEX IF EXISTS "cms"."payload_locked_documents_rels_page_blocks_id_idx";
    ALTER TABLE "cms"."payload_locked_documents_rels" DROP COLUMN IF EXISTS "page_blocks_id";

    DROP TABLE IF EXISTS "cms"."page_blocks" CASCADE;
    DROP TYPE IF EXISTS "cms"."enum_page_blocks_status";
    DROP TYPE IF EXISTS "cms"."enum_page_blocks_locale";
    DROP TYPE IF EXISTS "cms"."enum_page_blocks_kind";
  `)
}
