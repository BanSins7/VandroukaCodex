import type { CollectionConfig } from "payload";
import { writePayloadAudit } from "../audit";
import { revalidatePublicContent } from "../lib/revalidatePublicContent";
import { canDeleteContent, canManageContent } from "./contentAccess";

function validateMediaUrl(value: unknown) {
  const url = String(value ?? "").trim();
  if (!url) return "Укажите путь или ссылку на файл";
  if (/^(\/|https:\/\/)/i.test(url)) return true;
  return "Используйте путь из public (/media/photo.webp) или полный HTTPS-адрес";
}

function validateOptionalHttps(value: unknown) {
  const url = String(value ?? "").trim();
  if (!url) return true;
  return /^https:\/\//i.test(url) || "Используйте полный HTTPS-адрес";
}

export const Media: CollectionConfig = {
  slug: "site-media",
  labels: { singular: "Медиафайл", plural: "Медиатека" },
  admin: {
    useAsTitle: "title",
    group: "Контент сайта",
    defaultColumns: ["title", "slot_key", "kind", "status", "rights_status", "updatedAt"],
    description:
      "Изображения и видео сайта. Сначала добавьте файл и подписи, затем проверьте права. Материалы со статусом «Нужно проверить» не отдаются публично.",
  },
  access: {
    read: ({ req }) =>
      req.user
        ? true
        : {
            and: [
              { status: { equals: "published" } },
              { rights_status: { not_equals: "review" } },
            ],
          },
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
      defaultValue: "draft",
      options: [
        { label: "Черновик", value: "draft" },
        { label: "Опубликовано", value: "published" },
      ],
      admin: { position: "sidebar" },
    },
    {
      name: "kind",
      type: "select",
      label: "Тип",
      required: true,
      defaultValue: "image",
      options: [
        { label: "Изображение", value: "image" },
        { label: "Видео", value: "video" },
      ],
      admin: { position: "sidebar" },
    },
    {
      name: "rights_status",
      type: "select",
      label: "Права на использование",
      required: true,
      defaultValue: "review",
      options: [
        { label: "Собственный материал BELTRIP", value: "owned" },
        { label: "Разрешение правообладателя", value: "permission" },
        { label: "Свободная лицензия", value: "licensed" },
        { label: "Нужно проверить", value: "review" },
      ],
      admin: { position: "sidebar", description: "Не публикуйте внешний материал, пока права не проверены." },
    },
    {
      name: "verified_at",
      type: "date",
      label: "Права проверены",
      admin: { position: "sidebar", date: { pickerAppearance: "dayAndTime" } },
    },

    {
      type: "collapsible",
      label: "Файл и привязка",
      admin: { initCollapsed: false },
      fields: [
        { name: "title", type: "text", label: "Название", required: true },
        {
          name: "slot_key",
          type: "text",
          label: "Ключ использования",
          unique: true,
          index: true,
          admin: {
            description:
              "Стабильный ключ экрана: auth.hero.background, landing.place.mir, seo.default-og. Для блоков страниц можно использовать page.<slug>.*.",
          },
        },
        {
          name: "url",
          type: "text",
          label: "Путь / URL файла",
          required: true,
          validate: validateMediaUrl,
          admin: { description: "Например /media/mir-castle.webp или https://cdn.example.by/mir-castle.webp" },
        },
      ],
    },

    {
      type: "collapsible",
      label: "Альтернативный текст",
      admin: { initCollapsed: false },
      fields: [
        {
          type: "tabs",
          tabs: [
            { label: "Русский", fields: [{ name: "alt_ru", type: "text", label: "Альтернативный текст (RU)" }] },
            { label: "Беларуская", fields: [{ name: "alt_be", type: "text", label: "Альтэрнатыўны тэкст (BE)" }] },
            { label: "English", fields: [{ name: "alt_en", type: "text", label: "Alternative text (EN)" }] },
            { label: "简体中文", fields: [{ name: "alt_zh", type: "text", label: "替代文本 (ZH)" }] },
          ],
        },
      ],
    },

    {
      type: "collapsible",
      label: "Источник и лицензия",
      admin: { initCollapsed: false },
      fields: [
        { name: "source_url", type: "text", label: "Страница источника", validate: validateOptionalHttps },
        {
          type: "row",
          fields: [
            { name: "author", type: "text", label: "Автор / правообладатель", admin: { width: "50%" } },
            { name: "license", type: "text", label: "Лицензия", admin: { width: "50%" } },
          ],
        },
        { name: "license_url", type: "text", label: "Ссылка на лицензию", validate: validateOptionalHttps },
        { name: "attribution", type: "textarea", label: "Строка атрибуции" },
      ],
    },
  ],
  hooks: {
    beforeChange: [
      ({ data }) => ({
        ...data,
        slot_key: String(data?.slot_key ?? "").trim() || null,
        url: String(data?.url ?? "").trim(),
        source_url: String(data?.source_url ?? "").trim() || null,
        license_url: String(data?.license_url ?? "").trim() || null,
      }),
    ],
    afterChange: [
      async ({ doc, previousDoc, operation, req }) => {
        await writePayloadAudit(
          req,
          `site-media.${operation}`,
          "site_media",
          doc.id,
          previousDoc ? { title: previousDoc.title, rights_status: previousDoc.rights_status } : null,
          { title: doc.title, rights_status: doc.rights_status },
        );
        revalidatePublicContent();
        return doc;
      },
    ],
    afterDelete: [
      async ({ doc, req }) => {
        await writePayloadAudit(req, "site-media.delete", "site_media", doc.id, { title: doc.title }, null);
        revalidatePublicContent();
        return doc;
      },
    ],
  },
};
