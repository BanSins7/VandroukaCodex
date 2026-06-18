import type { CollectionConfig } from "payload";

export const Pages: CollectionConfig = {
  slug: "pages",
  admin: {
    useAsTitle: "title",
    description: "Статические страницы сайта (О платформе, Контакты и др.)",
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
      required: true,
      unique: true,
      admin: {
        description: "Например: about, contacts, privacy, terms",
      },
    },
    {
      name: "title",
      type: "text",
      required: true,
    },
    {
      name: "subtitle",
      type: "text",
    },
    {
      name: "body",
      type: "richText",
      label: "Основной контент",
    },
    {
      name: "metaDescription",
      type: "text",
      admin: { description: "SEO-описание страницы" },
    },
    {
      name: "updatedBy",
      type: "text",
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
  },
};
