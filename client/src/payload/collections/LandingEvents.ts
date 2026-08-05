import type { CollectionConfig } from "payload";
import { writePayloadAudit } from "../audit";
import { canDeleteContent, canManageContent } from "./contentAccess";

export const LandingEvents: CollectionConfig = {
  slug: "events",
  labels: { singular: "Событие", plural: "События" },
  admin: {
    useAsTitle: "title",
    group: "Контент",
    defaultColumns: ["title", "category", "status", "month_index", "position"],
    description: "Публичные события лендинга и календаря.",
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
    { name: "category", type: "text", label: "Категория", required: true },
    { name: "description", type: "textarea", label: "Описание", required: true },
    { name: "image", type: "text", label: "URL изображения", required: true },
    { name: "location", type: "text", label: "Локация" },
    { name: "price", type: "text", label: "Цена" },
    { name: "month_index", type: "number", label: "Месяц 0-11", min: 0, max: 11, defaultValue: 0 },
    { name: "event_date", type: "date", label: "Дата события", admin: { date: { pickerAppearance: "dayOnly" } } },
    { name: "position", type: "number", label: "Позиция", defaultValue: 0, admin: { position: "sidebar" } },
    { name: "featured", type: "checkbox", label: "Показывать на главной", defaultValue: false, admin: { position: "sidebar" } },
  ],
  hooks: {
    beforeChange: [
      ({ data }) => {
        if (!data) return data;
        const title = String(data.title ?? "");
        const slug = String(data.slug ?? "").trim() || title.toLowerCase().replace(/ё/g, "е").replace(/[^a-zа-я0-9]+/gi, "-").replace(/^-+|-+$/g, "").slice(0, 80);
        return { ...data, slug: slug || `event-${Date.now()}` };
      },
    ],
    afterChange: [async ({ doc, previousDoc, operation, req }) => {
      await writePayloadAudit(req, `event.${operation}`, "events", doc.id,
        previousDoc ? { title: previousDoc.title, status: previousDoc.status } : null,
        { title: doc.title, status: doc.status });
      return doc;
    }],
    afterDelete: [async ({ doc, req }) => {
      await writePayloadAudit(req, "event.delete", "events", doc.id, { title: doc.title, status: doc.status }, null);
      return doc;
    }],
  },
};
