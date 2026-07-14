import type { CollectionConfig } from "payload";
import { writePayloadAudit } from "../audit";

export const FaqItems: CollectionConfig = {
  slug: "faq-items",
  labels: {
    singular: "Вопрос FAQ",
    plural: "Вопросы FAQ",
  },
  admin: {
    useAsTitle: "question",
    description: "Вопросы и ответы для страницы FAQ",
    group: "Контент",
    defaultColumns: ["question", "category", "position"],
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
      name: "category",
      type: "select",
      label: "Категория",
      required: true,
      options: [
        { label: "Общее", value: "Общее" },
        { label: "Аккаунт", value: "Аккаунт" },
        { label: "Маршруты", value: "Маршруты" },
        { label: "Группы", value: "Группы" },
        { label: "Оплата", value: "Оплата" },
      ],
    },
    {
      name: "question",
      type: "text",
      label: "Вопрос",
      required: true,
    },
    {
      name: "answer",
      type: "textarea",
      label: "Ответ",
      required: true,
    },
    {
      name: "position",
      type: "number",
      label: "Позиция",
      defaultValue: 0,
      admin: { description: "Порядок отображения (меньше = выше)" },
    },
  ],
  hooks: {
    afterChange: [async ({ doc, previousDoc, operation, req }) => {
      await writePayloadAudit(req, `faq.${operation}`, "faq_items", doc.id,
        previousDoc ? { question: previousDoc.question, category: previousDoc.category } : null,
        { question: doc.question, category: doc.category });
      return doc;
    }],
    afterDelete: [async ({ doc, req }) => {
      await writePayloadAudit(req, "faq.delete", "faq_items", doc.id,
        { question: doc.question, category: doc.category }, null);
      return doc;
    }],
  },
};
