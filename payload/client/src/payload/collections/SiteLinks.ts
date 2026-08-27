import type { CollectionConfig } from "payload";
import { writePayloadAudit } from "../audit";
import { revalidatePublicContent } from "../lib/revalidatePublicContent";
import { canDeleteContent, canManageContent } from "./contentAccess";

const LINK_ZONES = [
  { label: "Главное меню", value: "primary" },
  { label: "Подвал — Продукт", value: "footer-product" },
  { label: "Подвал — Компания", value: "footer-company" },
  { label: "Лендинг — юридические ссылки", value: "landing-legal" },
  { label: "Личный кабинет — подвал", value: "app-footer" },
] as const;

function validateHref(value: unknown) {
  const href = String(value ?? "").trim();
  if (!href) return "Укажите ссылку";
  if (/^(\/|https:\/\/|mailto:|tel:)/i.test(href)) return true;
  return "Разрешены внутренние пути (/about), HTTPS, mailto: и tel:";
}

export const SiteLinks: CollectionConfig = {
  slug: "site-links",
  labels: { singular: "Ссылка сайта", plural: "Меню и ссылки" },
  admin: {
    useAsTitle: "label_ru",
    group: "Настройки сайта",
    defaultColumns: ["label_ru", "zone", "href", "status", "position"],
    description:
      "Пункты главного меню и подвала. Выберите зону, укажите подписи на языках и ссылку. Порядок задаётся числом «Позиция».",
  },
  access: {
    read: ({ req }) => (req.user ? true : { status: { equals: "published" } }),
    create: canManageContent,
    update: canManageContent,
    delete: canDeleteContent,
  },
  fields: [
    {
      name: "status",
      type: "select",
      label: "Статус",
      required: true,
      defaultValue: "published",
      options: [
        { label: "Черновик", value: "draft" },
        { label: "Опубликовано", value: "published" },
      ],
      admin: { position: "sidebar" },
    },
    {
      name: "zone",
      type: "select",
      label: "Где показывать",
      required: true,
      options: [...LINK_ZONES],
      admin: { position: "sidebar" },
    },
    {
      name: "external",
      type: "checkbox",
      label: "Открывать в новой вкладке",
      defaultValue: false,
      admin: { position: "sidebar", description: "Обычно включается только для внешних сайтов." },
    },
    { name: "position", type: "number", label: "Позиция", defaultValue: 0, admin: { position: "sidebar" } },

    {
      type: "collapsible",
      label: "Название ссылки",
      admin: { initCollapsed: false },
      fields: [
        {
          type: "tabs",
          tabs: [
            { label: "Русский", fields: [{ name: "label_ru", type: "text", label: "Название (RU)", required: true }] },
            { label: "Беларуская", fields: [{ name: "label_be", type: "text", label: "Назва (BE)" }] },
            { label: "English", fields: [{ name: "label_en", type: "text", label: "Label (EN)" }] },
            { label: "简体中文", fields: [{ name: "label_zh", type: "text", label: "名称 (ZH)" }] },
          ],
        },
      ],
    },
    {
      type: "collapsible",
      label: "Куда ведёт",
      admin: { initCollapsed: false },
      fields: [
        {
          name: "href",
          type: "text",
          label: "Ссылка",
          required: true,
          validate: validateHref,
          admin: { description: "Например /catalog, https://example.by, mailto:hello@example.by или tel:+375..." },
        },
      ],
    },
  ],
  hooks: {
    afterChange: [
      async ({ doc, previousDoc, operation, req }) => {
        await writePayloadAudit(
          req,
          `site-link.${operation}`,
          "site_links",
          doc.id,
          previousDoc ? { label: previousDoc.label_ru, zone: previousDoc.zone } : null,
          { label: doc.label_ru, zone: doc.zone },
        );
        revalidatePublicContent();
        return doc;
      },
    ],
    afterDelete: [
      async ({ doc, req }) => {
        await writePayloadAudit(req, "site-link.delete", "site_links", doc.id, { label: doc.label_ru }, null);
        revalidatePublicContent();
        return doc;
      },
    ],
  },
};
