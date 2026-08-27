import { MigrateDownArgs, MigrateUpArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
    ALTER TYPE "cms"."enum_events_status" ADD VALUE IF NOT EXISTS 'archived';

    DO $$ BEGIN
      CREATE TYPE "cms"."enum_events_verification_status" AS ENUM('needs-review', 'verified', 'historical');
    EXCEPTION WHEN duplicate_object THEN null;
    END $$;

    DO $$ BEGIN
      CREATE TYPE "cms"."enum_events_photo_source_type" AS ENUM('catalog', 'wikimedia', 'beltrip-fallback', 'manual');
    EXCEPTION WHEN duplicate_object THEN null;
    END $$;

    ALTER TABLE "cms"."events"
      ADD COLUMN IF NOT EXISTS "verification_status" "cms"."enum_events_verification_status" DEFAULT 'needs-review' NOT NULL,
      ADD COLUMN IF NOT EXISTS "latitude" numeric,
      ADD COLUMN IF NOT EXISTS "longitude" numeric,
      ADD COLUMN IF NOT EXISTS "organizer" varchar,
      ADD COLUMN IF NOT EXISTS "phone" varchar,
      ADD COLUMN IF NOT EXISTS "email" varchar,
      ADD COLUMN IF NOT EXISTS "contact_info" varchar,
      ADD COLUMN IF NOT EXISTS "photo_source_type" "cms"."enum_events_photo_source_type" DEFAULT 'manual',
      ADD COLUMN IF NOT EXISTS "photo_catalog_id" varchar,
      ADD COLUMN IF NOT EXISTS "photo_source_url" varchar,
      ADD COLUMN IF NOT EXISTS "photo_attribution" varchar,
      ADD COLUMN IF NOT EXISTS "photo_license_code" varchar,
      ADD COLUMN IF NOT EXISTS "photo_license_url" varchar,
      ADD COLUMN IF NOT EXISTS "photo_verified_at" timestamp(3) with time zone,
      ADD COLUMN IF NOT EXISTS "source_key" varchar,
      ADD COLUMN IF NOT EXISTS "source_document" varchar,
      ADD COLUMN IF NOT EXISTS "source_row" numeric,
      ADD COLUMN IF NOT EXISTS "source_year" numeric,
      ADD COLUMN IF NOT EXISTS "source_date_raw" varchar;

    CREATE UNIQUE INDEX IF NOT EXISTS "events_source_key_idx" ON "cms"."events" USING btree ("source_key") WHERE "source_key" IS NOT NULL;
    CREATE INDEX IF NOT EXISTS "events_status_event_date_idx" ON "cms"."events" USING btree ("status", "event_date");
    CREATE INDEX IF NOT EXISTS "events_source_year_idx" ON "cms"."events" USING btree ("source_year");
  `)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
    DROP INDEX IF EXISTS "cms"."events_source_key_idx";
    DROP INDEX IF EXISTS "cms"."events_status_event_date_idx";
    DROP INDEX IF EXISTS "cms"."events_source_year_idx";

    ALTER TABLE "cms"."events"
      DROP COLUMN IF EXISTS "verification_status",
      DROP COLUMN IF EXISTS "latitude",
      DROP COLUMN IF EXISTS "longitude",
      DROP COLUMN IF EXISTS "organizer",
      DROP COLUMN IF EXISTS "phone",
      DROP COLUMN IF EXISTS "email",
      DROP COLUMN IF EXISTS "contact_info",
      DROP COLUMN IF EXISTS "photo_source_type",
      DROP COLUMN IF EXISTS "photo_catalog_id",
      DROP COLUMN IF EXISTS "photo_source_url",
      DROP COLUMN IF EXISTS "photo_attribution",
      DROP COLUMN IF EXISTS "photo_license_code",
      DROP COLUMN IF EXISTS "photo_license_url",
      DROP COLUMN IF EXISTS "photo_verified_at",
      DROP COLUMN IF EXISTS "source_key",
      DROP COLUMN IF EXISTS "source_document",
      DROP COLUMN IF EXISTS "source_row",
      DROP COLUMN IF EXISTS "source_year",
      DROP COLUMN IF EXISTS "source_date_raw";

    DROP TYPE IF EXISTS "cms"."enum_events_verification_status";
    DROP TYPE IF EXISTS "cms"."enum_events_photo_source_type";
    -- PostgreSQL cannot safely remove one enum value in-place. 'archived' is intentionally
    -- retained in enum_events_status on rollback; no rows reference it after the columns/data
    -- rollback performed by the release procedure.
  `)
}
