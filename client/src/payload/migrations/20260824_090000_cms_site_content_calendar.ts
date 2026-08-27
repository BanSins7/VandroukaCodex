import { MigrateDownArgs, MigrateUpArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
    DO $$ BEGIN
      CREATE TYPE "cms"."enum_site_media_rights_status" AS ENUM('owned', 'permission', 'licensed', 'review');
    EXCEPTION WHEN duplicate_object THEN null;
    END $$;
    DO $$ BEGIN
      CREATE TYPE "cms"."enum_site_media_status" AS ENUM('draft', 'published');
    EXCEPTION WHEN duplicate_object THEN null;
    END $$;
    DO $$ BEGIN
      CREATE TYPE "cms"."enum_site_media_kind" AS ENUM('image', 'video');
    EXCEPTION WHEN duplicate_object THEN null;
    END $$;
    DO $$ BEGIN
      CREATE TYPE "cms"."enum_site_settings_status" AS ENUM('draft', 'published');
    EXCEPTION WHEN duplicate_object THEN null;
    END $$;
    DO $$ BEGIN
      CREATE TYPE "cms"."enum_site_links_status" AS ENUM('draft', 'published');
    EXCEPTION WHEN duplicate_object THEN null;
    END $$;
    DO $$ BEGIN
      CREATE TYPE "cms"."enum_site_links_zone" AS ENUM('primary', 'footer-product', 'footer-company', 'landing-legal', 'app-footer');
    EXCEPTION WHEN duplicate_object THEN null;
    END $$;
    DO $$ BEGIN
      CREATE TYPE "cms"."enum_site_texts_status" AS ENUM('draft', 'published');
    EXCEPTION WHEN duplicate_object THEN null;
    END $$;
    DO $$ BEGIN
      CREATE TYPE "cms"."enum_site_texts_area" AS ENUM('global', 'landing', 'public', 'auth', 'dashboard', 'trips', 'billing', 'notifications', 'other');
    EXCEPTION WHEN duplicate_object THEN null;
    END $$;
    DO $$ BEGIN
      CREATE TYPE "cms"."enum_pages_locale" AS ENUM('ru', 'be', 'en', 'zh');
    EXCEPTION WHEN duplicate_object THEN null;
    END $$;

    CREATE TABLE IF NOT EXISTS "cms"."site_media" (
      "id" serial PRIMARY KEY NOT NULL,
      "status" "cms"."enum_site_media_status" DEFAULT 'draft' NOT NULL,
      "title" varchar NOT NULL,
      "slot_key" varchar,
      "kind" "cms"."enum_site_media_kind" DEFAULT 'image' NOT NULL,
      "url" varchar NOT NULL,
      "alt_ru" varchar,
      "alt_be" varchar,
      "alt_en" varchar,
      "alt_zh" varchar,
      "rights_status" "cms"."enum_site_media_rights_status" DEFAULT 'review' NOT NULL,
      "source_url" varchar,
      "author" varchar,
      "license" varchar,
      "license_url" varchar,
      "attribution" varchar,
      "verified_at" timestamp(3) with time zone,
      "updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
      "created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
    );

    CREATE TABLE IF NOT EXISTS "cms"."site_settings" (
      "id" serial PRIMARY KEY NOT NULL,
      "singleton_key" varchar DEFAULT 'main' NOT NULL,
      "status" "cms"."enum_site_settings_status" DEFAULT 'published' NOT NULL,
      "site_name" varchar DEFAULT 'BELTRIP' NOT NULL,
      "logo_url" varchar DEFAULT '/beltrip-logo.webp' NOT NULL,
      "contact_email" varchar DEFAULT 'hello@beltripplanner.com',
      "info_email" varchar DEFAULT 'info@beltripplanner.com',
      "support_email" varchar DEFAULT 'support@beltripplanner.com',
      "privacy_email" varchar DEFAULT 'privacy@beltripplanner.com',
      "legal_email" varchar DEFAULT 'legal@beltripplanner.com',
      "phone" varchar,
      "address" varchar,
      "legal_address" varchar,
      "hours" varchar,
      "company_legal_name" varchar,
      "unp" varchar,
      "registration_info" varchar,
      "hero_summer_video" varchar DEFAULT '/hero-summer.webm',
      "hero_winter_video" varchar DEFAULT '/hero-winter.webm',
      "default_og_image" varchar DEFAULT '/opengraph-image',
      "seo_title_ru" varchar,
      "seo_description_ru" varchar,
      "seo_title_be" varchar,
      "seo_description_be" varchar,
      "seo_title_en" varchar,
      "seo_description_en" varchar,
      "seo_title_zh" varchar,
      "seo_description_zh" varchar,
      "footer_copyright" varchar DEFAULT 'BELTRIP · TIC Belarus',
      "developer_name" varchar DEFAULT 'dioxoid.com',
      "developer_url" varchar DEFAULT 'https://dioxoid.com',
      "updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
      "created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
    );

    CREATE TABLE IF NOT EXISTS "cms"."site_links" (
      "id" serial PRIMARY KEY NOT NULL,
      "status" "cms"."enum_site_links_status" DEFAULT 'published' NOT NULL,
      "zone" "cms"."enum_site_links_zone" NOT NULL,
      "label_ru" varchar NOT NULL,
      "label_be" varchar,
      "label_en" varchar,
      "label_zh" varchar,
      "href" varchar NOT NULL,
      "external" boolean DEFAULT false,
      "position" numeric DEFAULT 0,
      "updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
      "created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
    );

    CREATE TABLE IF NOT EXISTS "cms"."site_texts" (
      "id" serial PRIMARY KEY NOT NULL,
      "status" "cms"."enum_site_texts_status" DEFAULT 'draft' NOT NULL,
      "key" varchar NOT NULL,
      "area" "cms"."enum_site_texts_area" DEFAULT 'other' NOT NULL,
      "description" varchar,
      "value_ru" varchar,
      "value_be" varchar,
      "value_en" varchar,
      "value_zh" varchar,
      "updated_by" varchar,
      "updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
      "created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
    );

    ALTER TABLE "cms"."events"
      ADD COLUMN IF NOT EXISTS "event_end_date" timestamp(3) with time zone,
      ADD COLUMN IF NOT EXISTS "date_label" varchar,
      ADD COLUMN IF NOT EXISTS "link" varchar;

    ALTER TABLE "cms"."pages"
      ADD COLUMN IF NOT EXISTS "page_key" varchar,
      ADD COLUMN IF NOT EXISTS "locale" "cms"."enum_pages_locale" DEFAULT 'ru' NOT NULL;
    UPDATE "cms"."pages"
      SET "page_key" = concat("slug", ':', coalesce("locale"::text, 'ru'))
      WHERE "page_key" IS NULL OR "page_key" = '';
    ALTER TABLE "cms"."pages" ALTER COLUMN "page_key" SET NOT NULL;

    DROP INDEX IF EXISTS "cms"."pages_slug_idx";
    CREATE INDEX IF NOT EXISTS "pages_slug_idx" ON "cms"."pages" USING btree ("slug");
    CREATE UNIQUE INDEX IF NOT EXISTS "pages_page_key_idx" ON "cms"."pages" USING btree ("page_key");

    CREATE UNIQUE INDEX IF NOT EXISTS "site_media_slot_key_idx" ON "cms"."site_media" USING btree ("slot_key");
    CREATE INDEX IF NOT EXISTS "site_media_updated_at_idx" ON "cms"."site_media" USING btree ("updated_at");
    CREATE INDEX IF NOT EXISTS "site_media_created_at_idx" ON "cms"."site_media" USING btree ("created_at");
    CREATE UNIQUE INDEX IF NOT EXISTS "site_settings_singleton_key_idx" ON "cms"."site_settings" USING btree ("singleton_key");
    CREATE INDEX IF NOT EXISTS "site_settings_updated_at_idx" ON "cms"."site_settings" USING btree ("updated_at");
    CREATE INDEX IF NOT EXISTS "site_settings_created_at_idx" ON "cms"."site_settings" USING btree ("created_at");
    CREATE INDEX IF NOT EXISTS "site_links_updated_at_idx" ON "cms"."site_links" USING btree ("updated_at");
    CREATE INDEX IF NOT EXISTS "site_links_created_at_idx" ON "cms"."site_links" USING btree ("created_at");
    CREATE UNIQUE INDEX IF NOT EXISTS "site_texts_key_idx" ON "cms"."site_texts" USING btree ("key");
    CREATE INDEX IF NOT EXISTS "site_texts_updated_at_idx" ON "cms"."site_texts" USING btree ("updated_at");
    CREATE INDEX IF NOT EXISTS "site_texts_created_at_idx" ON "cms"."site_texts" USING btree ("created_at");

    ALTER TABLE "cms"."payload_locked_documents_rels"
      ADD COLUMN IF NOT EXISTS "site_media_id" integer,
      ADD COLUMN IF NOT EXISTS "site_settings_id" integer,
      ADD COLUMN IF NOT EXISTS "site_links_id" integer,
      ADD COLUMN IF NOT EXISTS "site_texts_id" integer;

    DO $$ BEGIN
      ALTER TABLE "cms"."payload_locked_documents_rels"
        ADD CONSTRAINT "payload_locked_documents_rels_site_media_fk"
        FOREIGN KEY ("site_media_id") REFERENCES "cms"."site_media"("id") ON DELETE cascade ON UPDATE no action;
    EXCEPTION WHEN duplicate_object THEN null;
    END $$;
    DO $$ BEGIN
      ALTER TABLE "cms"."payload_locked_documents_rels"
        ADD CONSTRAINT "payload_locked_documents_rels_site_settings_fk"
        FOREIGN KEY ("site_settings_id") REFERENCES "cms"."site_settings"("id") ON DELETE cascade ON UPDATE no action;
    EXCEPTION WHEN duplicate_object THEN null;
    END $$;
    DO $$ BEGIN
      ALTER TABLE "cms"."payload_locked_documents_rels"
        ADD CONSTRAINT "payload_locked_documents_rels_site_links_fk"
        FOREIGN KEY ("site_links_id") REFERENCES "cms"."site_links"("id") ON DELETE cascade ON UPDATE no action;
    EXCEPTION WHEN duplicate_object THEN null;
    END $$;
    DO $$ BEGIN
      ALTER TABLE "cms"."payload_locked_documents_rels"
        ADD CONSTRAINT "payload_locked_documents_rels_site_texts_fk"
        FOREIGN KEY ("site_texts_id") REFERENCES "cms"."site_texts"("id") ON DELETE cascade ON UPDATE no action;
    EXCEPTION WHEN duplicate_object THEN null;
    END $$;

    CREATE INDEX IF NOT EXISTS "payload_locked_documents_rels_site_media_id_idx" ON "cms"."payload_locked_documents_rels" USING btree ("site_media_id");
    CREATE INDEX IF NOT EXISTS "payload_locked_documents_rels_site_settings_id_idx" ON "cms"."payload_locked_documents_rels" USING btree ("site_settings_id");
    CREATE INDEX IF NOT EXISTS "payload_locked_documents_rels_site_links_id_idx" ON "cms"."payload_locked_documents_rels" USING btree ("site_links_id");
    CREATE INDEX IF NOT EXISTS "payload_locked_documents_rels_site_texts_id_idx" ON "cms"."payload_locked_documents_rels" USING btree ("site_texts_id");
  `)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
    ALTER TABLE "cms"."payload_locked_documents_rels" DROP CONSTRAINT IF EXISTS "payload_locked_documents_rels_site_media_fk";
    ALTER TABLE "cms"."payload_locked_documents_rels" DROP CONSTRAINT IF EXISTS "payload_locked_documents_rels_site_settings_fk";
    ALTER TABLE "cms"."payload_locked_documents_rels" DROP CONSTRAINT IF EXISTS "payload_locked_documents_rels_site_links_fk";
    ALTER TABLE "cms"."payload_locked_documents_rels" DROP CONSTRAINT IF EXISTS "payload_locked_documents_rels_site_texts_fk";
    ALTER TABLE "cms"."payload_locked_documents_rels"
      DROP COLUMN IF EXISTS "site_media_id",
      DROP COLUMN IF EXISTS "site_settings_id",
      DROP COLUMN IF EXISTS "site_links_id",
      DROP COLUMN IF EXISTS "site_texts_id";

    ALTER TABLE "cms"."events"
      DROP COLUMN IF EXISTS "event_end_date",
      DROP COLUMN IF EXISTS "date_label",
      DROP COLUMN IF EXISTS "link";

    DROP INDEX IF EXISTS "cms"."pages_page_key_idx";
    DROP INDEX IF EXISTS "cms"."pages_slug_idx";
    ALTER TABLE "cms"."pages"
      DROP COLUMN IF EXISTS "page_key",
      DROP COLUMN IF EXISTS "locale";
    CREATE UNIQUE INDEX IF NOT EXISTS "pages_slug_idx" ON "cms"."pages" USING btree ("slug");

    DROP TABLE IF EXISTS "cms"."site_media" CASCADE;
    DROP TABLE IF EXISTS "cms"."site_settings" CASCADE;
    DROP TABLE IF EXISTS "cms"."site_links" CASCADE;
    DROP TABLE IF EXISTS "cms"."site_texts" CASCADE;

    DROP TYPE IF EXISTS "cms"."enum_site_media_status";
    DROP TYPE IF EXISTS "cms"."enum_site_media_kind";
    DROP TYPE IF EXISTS "cms"."enum_site_media_rights_status";
    DROP TYPE IF EXISTS "cms"."enum_site_settings_status";
    DROP TYPE IF EXISTS "cms"."enum_site_links_status";
    DROP TYPE IF EXISTS "cms"."enum_site_links_zone";
    DROP TYPE IF EXISTS "cms"."enum_site_texts_status";
    DROP TYPE IF EXISTS "cms"."enum_site_texts_area";
    DROP TYPE IF EXISTS "cms"."enum_pages_locale";
  `)
}
