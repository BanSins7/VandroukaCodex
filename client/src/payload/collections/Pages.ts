import type { CollectionConfig } from "payload";
import { writePayloadAudit } from "../audit";
import { revalidatePublicContent } from "../lib/revalidatePublicContent";
import { canDeleteContent, canManageContent } from "./contentAccess";
import { validateCmsRichTextLinks } from "@/lib/cmsUrl";

const PAGE_BODY_MAX_CHARS = 15_000;
const PAGE_LOCALES = [
  { label: "Русский", value: "ru" },
  { label: "Беларуская", value: "be" },
  { label: "English", value: "en" },
  { label: "简体中文", value: "zh" },
] as const;

function richTextPlainTextLength(value: unknown): number {
  if (!value || typeof value !== "object") return 0;
  const node = value as Record<string, unknown>;
  const ownText = typeof node.text === "string" ? node.text.length : 0;
  const children = Array.isArray(node.children) ? node.children : [];
  const root = node.root && typeof node.root === "object" ? [node.root] : [];
  return ownText + [...root, ...children].reduce((sum, child) => sum + richTextPlainTextLength(child), 0);
}

function normalizedSlug(value: unknown) {
  return String(value ?? "")
    .trim()
    .toLowerCase()
    .replace(/^\/+|\/+$/g, "")
    .replace(/[^a-z0-9-]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-+|-+$/g, "");
}

const RESERVED_DYNAMIC_SLUGS = new Set([
  "admin", "api", "auth", "login", "register", "reset-password", "verify-email",
  "dashboard", "profile", "groups", "join", "shared-trip", "planner", "catalog",
  "events", "blog", "journal", "pricing", "uploads",
]);

export const Pages: CollectionConfig = {
  slug: "pages",
  labels: { singular: "Страница", plural: "Страницы сайта" },
  admin: {
    useAsTitle: "title",
    defaultColumns: ["title", "slug", "locale", "status", "updatedAt"],
    description:
      "Статические страницы сайта. При первичной синхронизации создаются безопасные черновики основных страниц; они не меняют публичный сайт, пока вы сами их не заполните и не опубликуете. Для каждого языка используется отдельная запись.",
    group: "Контент сайта",
  },
  access: {
    read: ({ req }) => {
      if (req.user) return true;
      return { status: { equals: "published" } };
    },
    create: canManageContent,
    update: canManageContent,
    delete: canDeleteContent,
  },
  fields: [
    { name: "page_key", type: "text", required: true, unique: true, admin: { hidden: true } },
    {
      name: "locale",
      type: "select",
      label: "Язык страницы",
      required: true,
      defaultValue: "ru",
      options: [...PAGE_LOCALES],
      admin: { position: "sidebar" },
    },
    {
      name: "status",
      type: "select",
      label: "Статус публикации",
      required: true,
      defaultValue: "draft",
      options: [
        { label: "Черновик", value: "draft" },
        { label: "Опубликовано", value: "published" },
      ],
      admin: { position: "sidebar", description: "Публикуйте после проверки текста и SEO." },
    },
    { name: "updatedBy", type: "text", label: "Последний редактор", admin: { position: "sidebar", readOnly: true } },

    {
      type: "collapsible",
      label: "Страница",
      admin: { initCollapsed: false },
      fields: [
        {
          type: "row",
          fields: [
            { name: "title", type: "text", label: "Заголовок", required: true, maxLength: 125, admin: { width: "65%" } },
            {
              name: "slug",
              type: "text",
              label: "Адрес (slug)",
              required: true,
              index: true,
              admin: { width: "35%", description: "Любой безопасный slug. Новые опубликованные страницы автоматически доступны по /<slug>." },
            },
          ],
        },
        { name: "subtitle", type: "text", label: "Подзаголовок" },
        {
          name: "body",
          type: "richText",
          label: "Основной контент",
          validate: (value: unknown) => {
            if (richTextPlainTextLength(value) > PAGE_BODY_MAX_CHARS) {
              return `Основной текст не должен превышать ${PAGE_BODY_MAX_CHARS.toLocaleString("ru-RU")} символов`;
            }
            return validateCmsRichTextLinks(value);
          },
          admin: { description: "До 15 000 символов. Форматирование и иллюстрации сохраняются редактором." },
        },
      ],
    },
    {
      type: "collapsible",
      label: "SEO",
      admin: { initCollapsed: true },
      fields: [
        { name: "metaTitle", type: "text", label: "SEO-заголовок", maxLength: 125, admin: { description: "До 125 символов." } },
        { name: "metaDescription", type: "textarea", label: "SEO-описание", admin: { description: "Описание для поисковых систем и социальных сетей." } },
      ],
    },
  ],
  hooks: {
    beforeValidate: [
      ({ data, originalDoc }) => {
        if (!data) return data;
        const merged = { ...(originalDoc ?? {}), ...data } as Record<string, unknown>;
        const slug = normalizedSlug(merged.slug);
        const locale = String(merged.locale ?? "ru");
        if (!slug) throw new Error("Укажите адрес страницы (slug)");
        if (RESERVED_DYNAMIC_SLUGS.has(slug)) {
          throw new Error(`Адрес «/${slug}» занят системной страницей BELTRIP и не может быть создан через CMS`);
        }
        return { ...data, slug, locale, page_key: `${slug}:${locale}` };
      },
    ],
    beforeChange: [
      async ({ data, originalDoc, req }) => {
        if (!data) return data;
        const merged = { ...(originalDoc ?? {}), ...data } as Record<string, unknown>;
        const nextSlug = normalizedSlug(merged.slug);
        const nextLocale = String(merged.locale ?? "ru");

        if (originalDoc) {
          const previousSlug = normalizedSlug(originalDoc.slug);
          const previousLocale = String(originalDoc.locale ?? "ru");
          if (previousSlug !== nextSlug || previousLocale !== nextLocale) {
            const blocks = await req.payload.find({
              collection: "page-blocks",
              overrideAccess: true,
              where: {
                and: [
                  { page_slug: { equals: previousSlug } },
                  { locale: { equals: previousLocale } },
                ],
              },
              limit: 1,
              pagination: false,
            });
            if (blocks.totalDocs > 0) {
              throw new Error("Нельзя менять slug или язык страницы, пока к ней привязаны блоки. Сначала перенесите или удалите блоки страницы.");
            }
          }
        }

        if (String(merged.status ?? "draft") === "published") {
          if (!String(merged.metaTitle ?? "").trim()) {
            throw new Error("Перед публикацией страницы заполните SEO-заголовок");
          }
          if (!String(merged.metaDescription ?? "").trim()) {
            throw new Error("Перед публикацией страницы заполните SEO-описание");
          }
        }

        if (req.user) data.updatedBy = (req.user as any).email ?? String((req.user as any).id);
        return data;
      },
    ],
    beforeDelete: [
      async ({ id, req }) => {
        const page = await req.payload.findByID({ collection: "pages", id, overrideAccess: true });
        const slug = normalizedSlug(page?.slug);
        const locale = String(page?.locale ?? "ru");
        if (!slug) return;
        const blocks = await req.payload.find({
          collection: "page-blocks",
          overrideAccess: true,
          where: { and: [{ page_slug: { equals: slug } }, { locale: { equals: locale } }] },
          limit: 1,
          pagination: false,
        });
        if (blocks.totalDocs > 0) {
          throw new Error("Нельзя удалить страницу, пока к ней привязаны блоки. Сначала удалите или перенесите блоки страницы.");
        }
      },
    ],
    afterChange: [
      async ({ doc, previousDoc, operation, req }) => {
        await writePayloadAudit(
          req,
          `page.${operation}`,
          "pages",
          doc.id,
          previousDoc ? { slug: previousDoc.slug, locale: previousDoc.locale, title: previousDoc.title } : null,
          { slug: doc.slug, locale: doc.locale, title: doc.title },
        );
        revalidatePublicContent();
        return doc;
      },
    ],
    afterDelete: [
      async ({ doc, req }) => {
        await writePayloadAudit(req, "page.delete", "pages", doc.id, { slug: doc.slug, locale: doc.locale, title: doc.title }, null);
        revalidatePublicContent();
        return doc;
      },
    ],
  },
};
