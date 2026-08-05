import type { CollectionConfig } from "payload";
import { writePayloadAudit } from "../audit";
import { canDeleteContent, canManageContent } from "./contentAccess";

export const Championships: CollectionConfig = {
  slug: "championships",
  labels: { singular: "Чемпионат", plural: "Чемпионаты" },
  admin: {
    useAsTitle: "title",
    group: "Контент",
    defaultColumns: ["title", "status", "start_date", "location", "position"],
    description: "Чемпионаты с привязанным жюри.",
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
        { label: "Архив", value: "archived" },
      ],
      admin: { position: "sidebar" },
    },
    { name: "title", type: "text", label: "Название", required: true },
    { name: "slug", type: "text", label: "Slug", unique: true },
    { name: "excerpt", type: "textarea", label: "Краткое описание", maxLength: 280 },
    { name: "description", type: "textarea", label: "Описание" },
    { name: "image", type: "text", label: "URL изображения" },
    { name: "location", type: "text", label: "Локация" },
    { name: "start_date", type: "date", label: "Дата начала", admin: { date: { pickerAppearance: "dayOnly" } } },
    { name: "end_date", type: "date", label: "Дата окончания", admin: { date: { pickerAppearance: "dayOnly" } } },
    {
      name: "jury",
      type: "relationship",
      label: "Жюри",
      relationTo: "jury-members",
      hasMany: true,
    },
    { name: "position", type: "number", label: "Позиция", defaultValue: 0, admin: { position: "sidebar" } },
    { name: "featured", type: "checkbox", label: "Показывать в избранном", defaultValue: false, admin: { position: "sidebar" } },
  ],
  hooks: {
    beforeChange: [
      ({ data }) => {
        if (!data) return data;
        const title = String(data.title ?? "");
        const slug = String(data.slug ?? "").trim() || title.toLowerCase().replace(/ё/g, "е").replace(/[^a-zа-я0-9]+/gi, "-").replace(/^-+|-+$/g, "").slice(0, 80);
        return { ...data, slug: slug || `championship-${Date.now()}` };
      },
    ],
    afterChange: [async ({ doc, previousDoc, operation, req }) => {
      await writePayloadAudit(req, `championship.${operation}`, "championships", doc.id,
        previousDoc ? { title: previousDoc.title, status: previousDoc.status } : null,
        { title: doc.title, status: doc.status });
      return doc;
    }],
    afterDelete: [async ({ doc, req }) => {
      await writePayloadAudit(req, "championship.delete", "championships", doc.id, { title: doc.title, status: doc.status }, null);
      return doc;
    }],
  },
};
