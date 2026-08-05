import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TYPE "cms"."enum_faq_items_page" AS ENUM('faq', 'pricing', 'profile-support');
  CREATE TYPE "cms"."enum_participants_status" AS ENUM('draft', 'published');
  CREATE TYPE "cms"."enum_championships_status" AS ENUM('draft', 'published', 'archived');
  CREATE TYPE "cms"."enum_events_status" AS ENUM('draft', 'published');
  CREATE TYPE "cms"."enum_opportunities_status" AS ENUM('draft', 'published');
  CREATE TYPE "cms"."enum_jury_members_status" AS ENUM('draft', 'published');
  ALTER TABLE "cms"."faq_items" ALTER COLUMN "category" SET DATA TYPE text USING "category"::text;
  UPDATE "cms"."faq_items"
    SET "category" = CASE "category"
      WHEN 'РћР±С‰РµРµ' THEN 'Общее'
      WHEN 'РђРєРєР°СѓРЅС‚' THEN 'Аккаунт'
      WHEN 'РњР°СЂС€СЂСѓС‚С‹' THEN 'Маршруты'
      WHEN 'Р“СЂСѓРїРїС‹' THEN 'Группы'
      WHEN 'РћРїР»Р°С‚Р°' THEN 'Оплата'
      ELSE "category"
    END;
  DROP TYPE "cms"."enum_faq_items_category";
  CREATE TYPE "cms"."enum_faq_items_category" AS ENUM('Общее', 'Аккаунт', 'Маршруты', 'Группы', 'Оплата', 'Support');
  ALTER TABLE "cms"."faq_items" ALTER COLUMN "category" SET DATA TYPE "cms"."enum_faq_items_category" USING "category"::"cms"."enum_faq_items_category";
  CREATE TABLE "cms"."participants" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"status" "cms"."enum_participants_status" DEFAULT 'draft' NOT NULL,
  	"name" varchar NOT NULL,
  	"slug" varchar,
  	"role" varchar,
  	"city" varchar,
  	"organization" varchar,
  	"bio" varchar,
  	"image" varchar,
  	"position" numeric DEFAULT 0,
  	"featured" boolean DEFAULT false,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  CREATE TABLE "cms"."championships" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"status" "cms"."enum_championships_status" DEFAULT 'draft' NOT NULL,
  	"title" varchar NOT NULL,
  	"slug" varchar,
  	"excerpt" varchar,
  	"description" varchar,
  	"image" varchar,
  	"location" varchar,
  	"start_date" timestamp(3) with time zone,
  	"end_date" timestamp(3) with time zone,
  	"position" numeric DEFAULT 0,
  	"featured" boolean DEFAULT false,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  CREATE TABLE "cms"."championships_rels" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"order" integer,
  	"parent_id" integer NOT NULL,
  	"path" varchar NOT NULL,
  	"jury_members_id" integer
  );
  
  CREATE TABLE "cms"."events" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"status" "cms"."enum_events_status" DEFAULT 'draft' NOT NULL,
  	"title" varchar NOT NULL,
  	"slug" varchar,
  	"category" varchar NOT NULL,
  	"description" varchar NOT NULL,
  	"image" varchar NOT NULL,
  	"location" varchar,
  	"price" varchar,
  	"month_index" numeric DEFAULT 0,
  	"event_date" timestamp(3) with time zone,
  	"position" numeric DEFAULT 0,
  	"featured" boolean DEFAULT false,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  CREATE TABLE "cms"."opportunities" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"status" "cms"."enum_opportunities_status" DEFAULT 'draft' NOT NULL,
  	"title" varchar NOT NULL,
  	"slug" varchar,
  	"description" varchar NOT NULL,
  	"image" varchar,
  	"cta_label" varchar,
  	"cta_href" varchar,
  	"position" numeric DEFAULT 0,
  	"featured" boolean DEFAULT false,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  CREATE TABLE "cms"."jury_members" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"status" "cms"."enum_jury_members_status" DEFAULT 'draft' NOT NULL,
  	"name" varchar NOT NULL,
  	"slug" varchar,
  	"role" varchar,
  	"organization" varchar,
  	"bio" varchar,
  	"image" varchar,
  	"position" numeric DEFAULT 0,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  ALTER TABLE "cms"."faq_items" ADD COLUMN "page" "cms"."enum_faq_items_page" DEFAULT 'faq' NOT NULL;
  ALTER TABLE "cms"."payload_locked_documents_rels" ADD COLUMN "participants_id" integer;
  ALTER TABLE "cms"."payload_locked_documents_rels" ADD COLUMN "championships_id" integer;
  ALTER TABLE "cms"."payload_locked_documents_rels" ADD COLUMN "events_id" integer;
  ALTER TABLE "cms"."payload_locked_documents_rels" ADD COLUMN "opportunities_id" integer;
  ALTER TABLE "cms"."payload_locked_documents_rels" ADD COLUMN "jury_members_id" integer;
  ALTER TABLE "cms"."championships_rels" ADD CONSTRAINT "championships_rels_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "cms"."championships"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "cms"."championships_rels" ADD CONSTRAINT "championships_rels_jury_members_fk" FOREIGN KEY ("jury_members_id") REFERENCES "cms"."jury_members"("id") ON DELETE cascade ON UPDATE no action;
  CREATE UNIQUE INDEX "participants_slug_idx" ON "cms"."participants" USING btree ("slug");
  CREATE INDEX "participants_updated_at_idx" ON "cms"."participants" USING btree ("updated_at");
  CREATE INDEX "participants_created_at_idx" ON "cms"."participants" USING btree ("created_at");
  CREATE UNIQUE INDEX "championships_slug_idx" ON "cms"."championships" USING btree ("slug");
  CREATE INDEX "championships_updated_at_idx" ON "cms"."championships" USING btree ("updated_at");
  CREATE INDEX "championships_created_at_idx" ON "cms"."championships" USING btree ("created_at");
  CREATE INDEX "championships_rels_order_idx" ON "cms"."championships_rels" USING btree ("order");
  CREATE INDEX "championships_rels_parent_idx" ON "cms"."championships_rels" USING btree ("parent_id");
  CREATE INDEX "championships_rels_path_idx" ON "cms"."championships_rels" USING btree ("path");
  CREATE INDEX "championships_rels_jury_members_id_idx" ON "cms"."championships_rels" USING btree ("jury_members_id");
  CREATE UNIQUE INDEX "events_slug_idx" ON "cms"."events" USING btree ("slug");
  CREATE INDEX "events_updated_at_idx" ON "cms"."events" USING btree ("updated_at");
  CREATE INDEX "events_created_at_idx" ON "cms"."events" USING btree ("created_at");
  CREATE UNIQUE INDEX "opportunities_slug_idx" ON "cms"."opportunities" USING btree ("slug");
  CREATE INDEX "opportunities_updated_at_idx" ON "cms"."opportunities" USING btree ("updated_at");
  CREATE INDEX "opportunities_created_at_idx" ON "cms"."opportunities" USING btree ("created_at");
  CREATE UNIQUE INDEX "jury_members_slug_idx" ON "cms"."jury_members" USING btree ("slug");
  CREATE INDEX "jury_members_updated_at_idx" ON "cms"."jury_members" USING btree ("updated_at");
  CREATE INDEX "jury_members_created_at_idx" ON "cms"."jury_members" USING btree ("created_at");
  ALTER TABLE "cms"."payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_participants_fk" FOREIGN KEY ("participants_id") REFERENCES "cms"."participants"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "cms"."payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_championships_fk" FOREIGN KEY ("championships_id") REFERENCES "cms"."championships"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "cms"."payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_events_fk" FOREIGN KEY ("events_id") REFERENCES "cms"."events"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "cms"."payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_opportunities_fk" FOREIGN KEY ("opportunities_id") REFERENCES "cms"."opportunities"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "cms"."payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_jury_members_fk" FOREIGN KEY ("jury_members_id") REFERENCES "cms"."jury_members"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "payload_locked_documents_rels_participants_id_idx" ON "cms"."payload_locked_documents_rels" USING btree ("participants_id");
  CREATE INDEX "payload_locked_documents_rels_championships_id_idx" ON "cms"."payload_locked_documents_rels" USING btree ("championships_id");
  CREATE INDEX "payload_locked_documents_rels_events_id_idx" ON "cms"."payload_locked_documents_rels" USING btree ("events_id");
  CREATE INDEX "payload_locked_documents_rels_opportunities_id_idx" ON "cms"."payload_locked_documents_rels" USING btree ("opportunities_id");
  CREATE INDEX "payload_locked_documents_rels_jury_members_id_idx" ON "cms"."payload_locked_documents_rels" USING btree ("jury_members_id");`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "cms"."participants" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "cms"."championships" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "cms"."championships_rels" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "cms"."events" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "cms"."opportunities" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "cms"."jury_members" DISABLE ROW LEVEL SECURITY;
  DROP TABLE "cms"."participants" CASCADE;
  DROP TABLE "cms"."championships" CASCADE;
  DROP TABLE "cms"."championships_rels" CASCADE;
  DROP TABLE "cms"."events" CASCADE;
  DROP TABLE "cms"."opportunities" CASCADE;
  DROP TABLE "cms"."jury_members" CASCADE;
  ALTER TABLE "cms"."payload_locked_documents_rels" DROP CONSTRAINT "payload_locked_documents_rels_participants_fk";
  
  ALTER TABLE "cms"."payload_locked_documents_rels" DROP CONSTRAINT "payload_locked_documents_rels_championships_fk";
  
  ALTER TABLE "cms"."payload_locked_documents_rels" DROP CONSTRAINT "payload_locked_documents_rels_events_fk";
  
  ALTER TABLE "cms"."payload_locked_documents_rels" DROP CONSTRAINT "payload_locked_documents_rels_opportunities_fk";
  
  ALTER TABLE "cms"."payload_locked_documents_rels" DROP CONSTRAINT "payload_locked_documents_rels_jury_members_fk";
  
  ALTER TABLE "cms"."faq_items" ALTER COLUMN "category" SET DATA TYPE text;
  DROP TYPE "cms"."enum_faq_items_category";
  CREATE TYPE "cms"."enum_faq_items_category" AS ENUM('Общее', 'Аккаунт', 'Маршруты', 'Группы', 'Оплата');
  ALTER TABLE "cms"."faq_items" ALTER COLUMN "category" SET DATA TYPE "cms"."enum_faq_items_category" USING "category"::"cms"."enum_faq_items_category";
  DROP INDEX "cms"."payload_locked_documents_rels_participants_id_idx";
  DROP INDEX "cms"."payload_locked_documents_rels_championships_id_idx";
  DROP INDEX "cms"."payload_locked_documents_rels_events_id_idx";
  DROP INDEX "cms"."payload_locked_documents_rels_opportunities_id_idx";
  DROP INDEX "cms"."payload_locked_documents_rels_jury_members_id_idx";
  ALTER TABLE "cms"."faq_items" DROP COLUMN "page";
  ALTER TABLE "cms"."payload_locked_documents_rels" DROP COLUMN "participants_id";
  ALTER TABLE "cms"."payload_locked_documents_rels" DROP COLUMN "championships_id";
  ALTER TABLE "cms"."payload_locked_documents_rels" DROP COLUMN "events_id";
  ALTER TABLE "cms"."payload_locked_documents_rels" DROP COLUMN "opportunities_id";
  ALTER TABLE "cms"."payload_locked_documents_rels" DROP COLUMN "jury_members_id";
  DROP TYPE "cms"."enum_faq_items_page";
  DROP TYPE "cms"."enum_participants_status";
  DROP TYPE "cms"."enum_championships_status";
  DROP TYPE "cms"."enum_events_status";
  DROP TYPE "cms"."enum_opportunities_status";
  DROP TYPE "cms"."enum_jury_members_status";`)
}
