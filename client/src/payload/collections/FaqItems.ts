import type { CollectionConfig } from "payload";

export const FaqItems: CollectionConfig = {
  slug: "faq-items",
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
      required: true,
    },
    {
      name: "answer",
      type: "textarea",
      required: true,
    },
    {
      name: "position",
      type: "number",
      defaultValue: 0,
      admin: { description: "Порядок отображения (меньше = выше)" },
    },
  ],
};
