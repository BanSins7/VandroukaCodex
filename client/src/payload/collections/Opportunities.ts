import type { CollectionConfig } from "payload";
import { writePayloadAudit } from "../audit";
import { canDeleteContent, canManageContent } from "./contentAccess";

export const Opportunities: CollectionConfig = {
  slug: "opportunities",
  labels: { singular: "Возможность", plural: "Возможности" },
  admin: {
    useAsTitle: "title",
    group: "Контент",
    defaultColumns: ["title", "status", "position", "updatedAt"],
    description: "Возможности / преимущества для публичных блоков.",
  },
  access: {
    read: canManageContent,
    create: canManageContent,
    update: canManageContent,
    delete: canDeleteContent,
  },
  fields: [
    {
      name: "status",
      type: "select",
      label: "Статус",
      defaultValue: "draft",
      required: true,
      options: [
        { label: "Черновик", value: "draft" },
        { label: "Опубликовано", value: "published" },
      ],
      admin: { position: "sidebar" },
    },
    { name: "title", type: "text", label: "Название", required: true },
    { name: "slug", type: "text", label: "Slug", unique: true },
    { name: "description", type: "textarea", label: "Описание", required: true },
    { name: "image", type: "text", label: "URL изображения" },
    { name: "cta_label", type: "text", label: "CTA текст" },
    { name: "cta_href", type: "text", label: "CTA ссылка" },
    { name: "position", type: "number", label: "Позиция", defaultValue: 0, admin: { position: "sidebar" } },
    { name: "featured", type: "checkbox", label: "Показывать в избранном", defaultValue: false, admin: { position: "sidebar" } },
  ],
  hooks: {
    beforeChange: [
      ({ data }) => {
        if (!data) return data;
        const title = String(data.title ?? "");
        const slug = String(data.slug ?? "").trim() || title.toLowerCase().replace(/ё/g, "е").replace(/[^a-zа-я0-9]+/gi, "-").replace(/^-+|-+$/g, "").slice(0, 80);
        return { ...data, slug: slug || `opportunity-${Date.now()}` };
      },
    ],
    afterChange: [async ({ doc, previousDoc, operation, req }) => {
      await writePayloadAudit(req, `opportunity.${operation}`, "opportunities", doc.id,
        previousDoc ? { title: previousDoc.title, status: previousDoc.status } : null,
        { title: doc.title, status: doc.status });
      return doc;
    }],
    afterDelete: [async ({ doc, req }) => {
      await writePayloadAudit(req, "opportunity.delete", "opportunities", doc.id, { title: doc.title, status: doc.status }, null);
      return doc;
    }],
  },
};
