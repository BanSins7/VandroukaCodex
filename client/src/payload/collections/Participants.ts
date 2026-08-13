import type { CollectionConfig } from "payload";
import { writePayloadAudit } from "../audit";
import { canDeleteContent, canManageContent } from "./contentAccess";

export const Participants: CollectionConfig = {
  slug: "participants",
  labels: { singular: "Участник", plural: "Участники" },
  admin: {
    useAsTitle: "name",
    group: "Контент",
    defaultColumns: ["name", "role", "status", "position", "updatedAt"],
    description: "Участники для публичных блоков и карточек.",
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
    { name: "name", type: "text", label: "Имя", required: true },
    { name: "slug", type: "text", label: "Slug", unique: true },
    { name: "role", type: "text", label: "Роль / подпись" },
    { name: "city", type: "text", label: "Город" },
    { name: "organization", type: "text", label: "Организация" },
    { name: "bio", type: "textarea", label: "Описание" },
    { name: "image", type: "text", label: "URL изображения" },
    { name: "position", type: "number", label: "Позиция", defaultValue: 0, admin: { position: "sidebar" } },
    { name: "featured", type: "checkbox", label: "Показывать в избранном", defaultValue: false, admin: { position: "sidebar" } },
  ],
  hooks: {
    beforeChange: [
      ({ data }) => {
        if (!data) return data;
        const name = String(data.name ?? "");
        const slug = String(data.slug ?? "").trim() || name.toLowerCase().replace(/ё/g, "е").replace(/[^a-zа-я0-9]+/gi, "-").replace(/^-+|-+$/g, "").slice(0, 80);
        return { ...data, slug: slug || `participant-${Date.now()}` };
      },
    ],
    afterChange: [async ({ doc, previousDoc, operation, req }) => {
      await writePayloadAudit(req, `participant.${operation}`, "participants", doc.id,
        previousDoc ? { name: previousDoc.name, status: previousDoc.status } : null,
        { name: doc.name, status: doc.status });
      return doc;
    }],
    afterDelete: [async ({ doc, req }) => {
      await writePayloadAudit(req, "participant.delete", "participants", doc.id, { name: doc.name, status: doc.status }, null);
      return doc;
    }],
  },
};
