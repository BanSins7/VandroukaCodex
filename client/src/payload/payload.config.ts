import { buildConfig } from "payload";
import path from "node:path";
import { postgresAdapter } from "@payloadcms/db-postgres";
import { lexicalEditor } from "@payloadcms/richtext-lexical";
import { ru } from "@payloadcms/translations/languages/ru";

import { AdminUsers } from "./collections/AdminUsers";
import { BlogPosts } from "./collections/BlogPosts";
import { Pages } from "./collections/Pages";
import { PageBlocks } from "./collections/PageBlocks";
import { LandingEvents } from "./collections/LandingEvents";
import { Media } from "./collections/Media";
import { SiteLinks } from "./collections/SiteLinks";
import { SiteSettings } from "./collections/SiteSettings";
import { SiteTexts } from "./collections/SiteTexts";
import { payloadAdminEmailAdapter } from "./emailAdapter";
import { getOptionalEnv } from "@/lib/env";

const isProduction = process.env.NODE_ENV === "production";
const configuredPayloadSecret = getOptionalEnv("PAYLOAD_SECRET");
const configuredDatabaseUrl = getOptionalEnv("DATABASE_URL");

if (isProduction && !configuredPayloadSecret) {
  throw new Error("PAYLOAD_SECRET is required in production");
}
if (isProduction && !configuredDatabaseUrl) {
  throw new Error("DATABASE_URL is required in production");
}

const payloadSecret = configuredPayloadSecret ?? "vandrouka-build-only-payload-secret";
const payloadDatabaseUrl =
  configuredDatabaseUrl ?? "postgres://payload:payload@127.0.0.1:5432/vandrouka_payload_missing";

export default buildConfig({
  // ── Основные настройки ────────────────────────────────────────────────────
  serverURL: process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000",
  secret: payloadSecret,
  email: payloadAdminEmailAdapter,

  // ── Локализация ───────────────────────────────────────────────────────────
  i18n: {
    supportedLanguages: { ru },
    fallbackLanguage: "ru",
  },

  // ── Редактор ──────────────────────────────────────────────────────────────
  editor: lexicalEditor(),

  // ── База данных ───────────────────────────────────────────────────────────
  // Та же PostgreSQL что и у Express-сервера.
  // Payload владеет только CMS-таблицами. Операционные данные читаются из public
  // отдельными allowlist API и не копируются в зеркала.
  db: postgresAdapter({
    pool: {
      connectionString: payloadDatabaseUrl,
    },
    schemaName: "cms",
    migrationDir: path.resolve(process.cwd(), "src/payload/migrations"),
    // Explicit migrations only. Dynamic push would try to drop the retired mirror
    // tables, which are intentionally preserved during the rollback window.
    push: false,
  }),

  // ── Коллекции ─────────────────────────────────────────────────────────────
  collections: [
    AdminUsers,
    Media,
    SiteSettings,
    SiteLinks,
    SiteTexts,
    BlogPosts,
    Pages,
    PageBlocks,
    LandingEvents,
  ],

  // ── Настройки Admin UI ────────────────────────────────────────────────────
  admin: {
    user: AdminUsers.slug,
    meta: {
      titleSuffix: "— BELTRIP Admin",
    },
    components: {
      providers: ["@/payload/components/AdminNavController"],
      beforeNavLinks: ["@/payload/components/AdminNavLinks"],
      graphics: {
        Logo: "@/payload/components/AdminLogo",
        Icon: "@/payload/components/AdminIcon",
      },
      views: {
        login: {
          Component: "@/payload/components/Login",
        },
        dashboard: {
          Component: "@/payload/components/AdminDashboardView",
        },
        account: {
          Component: "@/payload/components/AdminAccountView",
        },
        Data: {
          path: "/data",
          Component: "@/payload/components/AdminDataView",
        },
      },
    },
  },

  // ── TypeScript ────────────────────────────────────────────────────────────
  typescript: {
    outputFile: "src/payload/payload-types.ts",
  },
});
