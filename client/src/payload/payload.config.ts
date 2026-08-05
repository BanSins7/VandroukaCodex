import { buildConfig } from "payload";
import path from "node:path";
import { postgresAdapter } from "@payloadcms/db-postgres";
import { lexicalEditor } from "@payloadcms/richtext-lexical";
import { ru } from "@payloadcms/translations/languages/ru";

import { AdminUsers } from "./collections/AdminUsers";
import { BlogPosts } from "./collections/BlogPosts";
import { Pages } from "./collections/Pages";
import { FaqItems } from "./collections/FaqItems";
import { Participants } from "./collections/Participants";
import { Championships } from "./collections/Championships";
import { LandingEvents } from "./collections/LandingEvents";
import { Opportunities } from "./collections/Opportunities";
import { JuryMembers } from "./collections/JuryMembers";
import { payloadAdminEmailAdapter } from "./emailAdapter";
import { getOptionalEnv } from "@/lib/env";

const payloadSecret = getOptionalEnv("PAYLOAD_SECRET") ?? "vandrouka-build-only-payload-secret";
const payloadDatabaseUrl =
  getOptionalEnv("DATABASE_URL") ?? "postgres://payload:payload@127.0.0.1:5432/vandrouka_payload_missing";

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
    BlogPosts,
    Pages,
    FaqItems,
    Participants,
    Championships,
    LandingEvents,
    Opportunities,
    JuryMembers,
  ],

  // ── Настройки Admin UI ────────────────────────────────────────────────────
  admin: {
    user: AdminUsers.slug,
    meta: {
      titleSuffix: "— Vandrouka Admin",
    },
    components: {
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
          Component: "@/payload/components/Dashboard",
        },
        Data: {
          path: "/data",
          Component: "@/payload/components/ResourceBrowser",
        },
        Security: {
          path: "/security",
          Component: "@/payload/components/Security",
        },
      },
    },
  },

  // ── TypeScript ────────────────────────────────────────────────────────────
  typescript: {
    outputFile: "src/payload/payload-types.ts",
  },
});
