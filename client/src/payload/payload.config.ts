import { buildConfig } from "payload";
import { postgresAdapter } from "@payloadcms/db-postgres";
import { lexicalEditor } from "@payloadcms/richtext-lexical";
import { ru } from "@payloadcms/translations/languages/ru";

import { AdminUsers } from "./collections/AdminUsers";
import { Users } from "./collections/Users";
import { Trips } from "./collections/Trips";
import { Subscriptions } from "./collections/Subscriptions";
import { Bookings } from "./collections/Bookings";
import { GroupMessages } from "./collections/GroupMessages";
import { BlogPosts } from "./collections/BlogPosts";
import { Attractions } from "./collections/Attractions";
import { Pages } from "./collections/Pages";
import { FaqItems } from "./collections/FaqItems";

export default buildConfig({
  // ── Основные настройки ────────────────────────────────────────────────────
  serverURL: process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000",
  secret: process.env.PAYLOAD_SECRET ?? "vandrouka-payload-secret-change-in-production",

  // ── Локализация ───────────────────────────────────────────────────────────
  i18n: {
    supportedLanguages: { ru },
    fallbackLanguage: "ru",
  },

  // ── Редактор ──────────────────────────────────────────────────────────────
  editor: lexicalEditor(),

  // ── База данных ───────────────────────────────────────────────────────────
  // Та же PostgreSQL что и у Express-сервера.
  // Payload создаёт свои таблицы (admin_users, app_users, app_trips, etc.)
  // и НЕ трогает существующие таблицы (users, trips, bookings, group_messages).
  // Синхронизация данных происходит через хуки afterRead/afterChange.
  db: postgresAdapter({
    pool: {
      connectionString:
        process.env.DATABASE_URL ??
        "postgresql://postgres:admin@localhost:5432/vandrouka",
    },
    schemaName: "cms",
    // push: true — автоматически применяет изменения схемы в dev-режиме
    // В продакшне нужно использовать миграции: push: false
    push: process.env.NODE_ENV !== "production",
  }),

  // ── Коллекции ─────────────────────────────────────────────────────────────
  collections: [
    AdminUsers,    // slug: "admin-users"  — Payload auth, таблица admin_users
    Users,         // slug: "app-users"    — зеркало таблицы users
    Trips,         // slug: "app-trips"    — зеркало таблицы trips
    Subscriptions, // slug: "subscriptions" — новая таблица subscriptions
    Bookings,      // slug: "app-bookings" — зеркало таблицы bookings
    GroupMessages, // slug: "app-messages" — зеркало таблицы group_messages
    BlogPosts,     // slug: "blog-posts" — пользовательские статьи с модерацией
    Attractions,   // slug: "attractions" — достопримечательности Беларуси
    Pages,         // slug: "pages"       — статические страницы (about, contacts, privacy, terms)
    FaqItems,      // slug: "faq-items"   — вопросы и ответы для страницы FAQ
  ],

  // ── Настройки Admin UI ────────────────────────────────────────────────────
  admin: {
    user: AdminUsers.slug,
    meta: {
      titleSuffix: "— Vandrouka Admin",
    },
    components: {
      graphics: {
        Logo: "@/payload/components/AdminLogo",
        Icon: "@/payload/components/AdminIcon",
      },
      views: {
        Dashboard: {
          Component: "@/payload/components/Dashboard",
        },
      },
    },
  },

  // ── TypeScript ────────────────────────────────────────────────────────────
  typescript: {
    outputFile: "src/payload/payload-types.ts",
  },
});
