import type { CollectionConfig } from "payload";
import { writePayloadAudit } from "../audit";

const PAGE_BODY_MAX_CHARS = 15_000;

function richTextPlainTextLength(value: unknown): number {
  if (!value || typeof value !== "object") return 0;
  const node = value as Record<string, unknown>;
  const ownText = typeof node.text === "string" ? node.text.length : 0;
  const children = Array.isArray(node.children) ? node.children : [];
  const root = node.root && typeof node.root === "object" ? [node.root] : [];
  return ownText + [...root, ...children].reduce((sum, child) => sum + richTextPlainTextLength(child), 0);
}

export const Pages: CollectionConfig = {
  slug: "pages",
  labels: {
    singular: "Страница",
    plural: "Страницы",
  },
  admin: {
    useAsTitle: "title",
    description: "Статические страницы сайта. Используйте slug: about, tariffs, contacts, privacy, terms. Черновики не публикуются. Если опубликованная запись существует, публичная страница автоматически берёт заголовок, подзаголовок и основной текст из CMS.",
    group: "Контент",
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
    {
      name: "slug",
      type: "text",
      label: "Адрес (slug)",
      required: true,
      unique: true,
      admin: {
        description: "Поддерживаемые публичные страницы: about, tariffs, contacts, privacy, terms",
      },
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
      admin: { position: "sidebar" },
    },
    {
      name: "title",
      type: "text",
      label: "Заголовок",
      required: true,
      maxLength: 125,
    },
    {
      name: "subtitle",
      type: "text",
      label: "Подзаголовок",
    },
    {
      name: "body",
      type: "richText",
      label: "Основной контент",
      validate: (value: unknown) =>
        richTextPlainTextLength(value) <= PAGE_BODY_MAX_CHARS ||
        `Основной текст не должен превышать ${PAGE_BODY_MAX_CHARS.toLocaleString("ru-RU")} символов`,
      admin: { description: "До 15 000 символов текста; форматирование и иллюстрации сохраняются редактором." },
    },
    {
      name: "metaTitle",
      type: "text",
      label: "SEO-заголовок",
      maxLength: 125,
      admin: { description: "Заголовок страницы для поисковых систем (до 125 символов)" },
    },
    {
      name: "metaDescription",
      type: "text",
      label: "SEO-описание",
      admin: { description: "SEO-описание страницы" },
    },
    {
      name: "updatedBy",
      type: "text",
      label: "Кем обновлено",
      admin: { readOnly: true },
    },
  ],
  hooks: {
    beforeChange: [
      ({ data, req }) => {
        if (req.user) data.updatedBy = (req.user as any).email ?? String((req.user as any).id);
        return data;
      },
    ],
    afterChange: [
      async ({ doc, previousDoc, operation, req }) => {
        await writePayloadAudit(req, `page.${operation}`, "pages", doc.id,
          previousDoc ? { slug: previousDoc.slug, title: previousDoc.title } : null,
          { slug: doc.slug, title: doc.title });
        return doc;
      },
    ],
    afterDelete: [async ({ doc, req }) => {
      await writePayloadAudit(req, "page.delete", "pages", doc.id, { slug: doc.slug, title: doc.title }, null);
      return doc;
    }],
  },
};
