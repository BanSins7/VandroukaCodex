import type { CollectionConfig } from "payload";
import { writePayloadAudit } from "../audit";
import { revalidatePublicContent } from "../lib/revalidatePublicContent";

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

export const Pages: CollectionConfig = {
  slug: "pages",
  labels: { singular: "Страница", plural: "Страницы сайта" },
  admin: {
    useAsTitle: "title",
    defaultColumns: ["title", "slug", "locale", "status", "updatedAt"],
    description:
      "Статические страницы сайта. Основной текст и SEO разделены по блокам; для каждого языка используется отдельная запись.",
    group: "Контент сайта",
  },
  access: {
    read: ({ req }) => {
      if (req.user) return true;
      return { status: { equals: "published" } };
    },
    create: ({ req }) => {
      const role = (req.user as any)?.role;
      return role === "superadmin" || role === "admin" || role === "content-manager";
    },
    update: ({ req }) => {
      const role = (req.user as any)?.role;
      return role === "superadmin" || role === "admin" || role === "content-manager";
    },
    delete: ({ req }) => {
      const role = (req.user as any)?.role;
      return role === "superadmin" || role === "admin";
    },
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
              admin: { width: "35%", description: "about, tariffs, contacts, privacy, terms, payment-info, cooperation, faq" },
            },
          ],
        },
        { name: "subtitle", type: "text", label: "Подзаголовок" },
        {
          name: "body",
          type: "richText",
          label: "Основной контент",
          validate: (value: unknown) =>
            richTextPlainTextLength(value) <= PAGE_BODY_MAX_CHARS ||
            `Основной текст не должен превышать ${PAGE_BODY_MAX_CHARS.toLocaleString("ru-RU")} символов`,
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
      ({ data }) => {
        if (!data) return data;
        const slug = normalizedSlug(data.slug);
        const locale = String(data.locale ?? "ru");
        return { ...data, slug, locale, page_key: `${slug}:${locale}` };
      },
    ],
    beforeChange: [
      ({ data, req }) => {
        if (req.user) data.updatedBy = (req.user as any).email ?? String((req.user as any).id);
        return data;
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
