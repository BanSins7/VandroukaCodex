import type { CollectionConfig } from "payload";
import { writePayloadAudit } from "../audit";
import { canDeleteContent, canManageContent } from "./contentAccess";

export const FaqItems: CollectionConfig = {
  slug: "faq-items",
  labels: {
    singular: "Вопрос FAQ",
    plural: "Вопросы FAQ",
  },
  admin: {
    useAsTitle: "question",
    description: "Вопросы и ответы для FAQ, тарифов и support-страницы профиля.",
    group: "Контент",
    defaultColumns: ["question", "page", "category", "position"],
  },
  access: {
    read: () => true,
    create: canManageContent,
    update: canManageContent,
    delete: canDeleteContent,
  },
  fields: [
    {
      name: "page",
      type: "select",
      label: "Страница",
      required: true,
      defaultValue: "faq",
      options: [
        { label: "FAQ", value: "faq" },
        { label: "Тарифы", value: "pricing" },
        { label: "Профиль / support", value: "profile-support" },
      ],
      admin: { position: "sidebar" },
    },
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
        { label: "Support", value: "Support" },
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
      admin: { description: "Порядок отображения: меньше = выше." },
    },
  ],
  hooks: {
    afterChange: [async ({ doc, previousDoc, operation, req }) => {
      await writePayloadAudit(req, `faq.${operation}`, "faq_items", doc.id,
        previousDoc ? { question: previousDoc.question, page: previousDoc.page, category: previousDoc.category } : null,
        { question: doc.question, page: doc.page, category: doc.category });
      return doc;
    }],
    afterDelete: [async ({ doc, req }) => {
      await writePayloadAudit(req, "faq.delete", "faq_items", doc.id,
        { question: doc.question, page: doc.page, category: doc.category }, null);
      return doc;
    }],
  },
};
