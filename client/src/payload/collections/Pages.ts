import type { CollectionConfig } from "payload";
import { writePayloadAudit } from "../audit";

export const Pages: CollectionConfig = {
  slug: "pages",
  labels: {
    singular: "Страница",
    plural: "Страницы",
  },
  admin: {
    useAsTitle: "title",
    description: "Статические страницы сайта. Используйте slug: about, contacts, privacy, terms. Если запись существует, публичная страница автоматически берёт заголовок, подзаголовок и основной текст из CMS.",
    group: "Контент",
  },
  access: {
    read: () => true,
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
        description: "Поддерживаемые публичные страницы: about, contacts, privacy, terms",
      },
    },
    {
      name: "title",
      type: "text",
      label: "Заголовок",
      required: true,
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
