import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
    CREATE SCHEMA IF NOT EXISTS "cms";

    DO $$ BEGIN
      CREATE TYPE "cms"."enum_admin_users_role" AS ENUM('superadmin', 'admin', 'content-manager', 'moderator');
    EXCEPTION WHEN duplicate_object THEN NULL; END $$;
    DO $$ BEGIN
      CREATE TYPE "cms"."enum_blog_posts_status" AS ENUM('pending', 'approved', 'rejected');
    EXCEPTION WHEN duplicate_object THEN NULL; END $$;
    DO $$ BEGIN
      CREATE TYPE "cms"."enum_blog_posts_category" AS ENUM('routes', 'tips', 'culture', 'nature', 'food', 'history');
    EXCEPTION WHEN duplicate_object THEN NULL; END $$;

    ALTER TABLE IF EXISTS "cms"."admin_users"
      ADD COLUMN IF NOT EXISTS "role" "cms"."enum_admin_users_role" DEFAULT 'admin' NOT NULL,
      ADD COLUMN IF NOT EXISTS "totp_enabled" boolean DEFAULT false,
      ADD COLUMN IF NOT EXISTS "totp_secret" varchar;

    CREATE TABLE IF NOT EXISTS "cms"."blog_posts" (
      "id" serial PRIMARY KEY NOT NULL,
      "status" "cms"."enum_blog_posts_status" DEFAULT 'pending' NOT NULL,
      "featured" boolean DEFAULT false,
      "category" "cms"."enum_blog_posts_category" DEFAULT 'tips' NOT NULL,
      "title" varchar NOT NULL,
      "slug" varchar,
      "excerpt" varchar NOT NULL,
      "content" varchar NOT NULL,
      "cover_image" varchar DEFAULT 'https://images.unsplash.com/photo-1500530855697-b586d89ba3ee?w=1200&q=80',
      "tags" varchar DEFAULT '',
      "submitted_by_id" varchar NOT NULL,
      "submitted_by_name" varchar NOT NULL,
      "submitted_by_email" varchar NOT NULL,
      "author_role" varchar DEFAULT 'Путешественник Vandrouka',
      "reading_time" numeric,
      "published_at" timestamp(3) with time zone,
      "rejection_reason" varchar,
      "updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
      "created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
    );

    ALTER TABLE "cms"."blog_posts"
      ADD COLUMN IF NOT EXISTS "status" "cms"."enum_blog_posts_status" DEFAULT 'pending' NOT NULL,
      ADD COLUMN IF NOT EXISTS "featured" boolean DEFAULT false,
      ADD COLUMN IF NOT EXISTS "category" "cms"."enum_blog_posts_category" DEFAULT 'tips' NOT NULL,
      ADD COLUMN IF NOT EXISTS "title" varchar,
      ADD COLUMN IF NOT EXISTS "slug" varchar,
      ADD COLUMN IF NOT EXISTS "excerpt" varchar,
      ADD COLUMN IF NOT EXISTS "content" varchar,
      ADD COLUMN IF NOT EXISTS "cover_image" varchar,
      ADD COLUMN IF NOT EXISTS "tags" varchar DEFAULT '',
      ADD COLUMN IF NOT EXISTS "submitted_by_id" varchar,
      ADD COLUMN IF NOT EXISTS "submitted_by_name" varchar,
      ADD COLUMN IF NOT EXISTS "submitted_by_email" varchar,
      ADD COLUMN IF NOT EXISTS "author_role" varchar DEFAULT 'Путешественник Vandrouka',
      ADD COLUMN IF NOT EXISTS "reading_time" numeric,
      ADD COLUMN IF NOT EXISTS "published_at" timestamp(3) with time zone,
      ADD COLUMN IF NOT EXISTS "rejection_reason" varchar,
      ADD COLUMN IF NOT EXISTS "updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
      ADD COLUMN IF NOT EXISTS "created_at" timestamp(3) with time zone DEFAULT now() NOT NULL;

    CREATE UNIQUE INDEX IF NOT EXISTS "blog_posts_slug_idx" ON "cms"."blog_posts" USING btree ("slug");
    CREATE INDEX IF NOT EXISTS "blog_posts_updated_at_idx" ON "cms"."blog_posts" USING btree ("updated_at");
    CREATE INDEX IF NOT EXISTS "blog_posts_created_at_idx" ON "cms"."blog_posts" USING btree ("created_at");

    ALTER TABLE IF EXISTS "cms"."payload_locked_documents_rels"
      ADD COLUMN IF NOT EXISTS "blog_posts_id" integer;
    CREATE INDEX IF NOT EXISTS "payload_locked_documents_rels_blog_posts_id_idx"
      ON "cms"."payload_locked_documents_rels" USING btree ("blog_posts_id");
  `)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  // This compatibility migration deliberately preserves production data.
  await db.execute(sql`SELECT 1`)
}
