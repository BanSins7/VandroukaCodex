import type { CollectionConfig } from "payload";
import { writePayloadAudit } from "../audit";
import { revalidatePublicContent } from "../lib/revalidatePublicContent";
import { canDeleteContent, canManageContent } from "./contentAccess";
import { validateCmsPublicAssetUrl, validateOptionalHttpsCmsUrl } from "@/lib/cmsUrl";

export const Media: CollectionConfig = {
  slug: "site-media",
  labels: { singular: "Медиафайл", plural: "Медиатека" },
  admin: {
    useAsTitle: "title",
    group: "Контент сайта",
    defaultColumns: ["title", "slot_key", "kind", "status", "rights_status", "updatedAt"],
    description:
      "Изображения и видео сайта. При первичной синхронизации сюда добавляются основные системные медиа как черновики «Нужно проверить». Фото каталога мест хранятся отдельно в «Каталоге мест» и здесь не дублируются. Публикуйте внешний материал только после проверки прав.",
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
          label: "Файл / URL",
          required: true,
          validate: (value) => validateCmsPublicAssetUrl(value, true),
          custom: { uploadKind: "media" },
          admin: {
            description: "Можно загрузить файл прямо здесь или указать безопасный внутренний путь / HTTPS URL.",
            components: { Field: "@/payload/components/UploadableUrlField" },
          },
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
        { name: "source_url", type: "text", label: "Страница источника", validate: validateOptionalHttpsCmsUrl },
        {
          type: "row",
          fields: [
            { name: "author", type: "text", label: "Автор / правообладатель", admin: { width: "50%" } },
            { name: "license", type: "text", label: "Лицензия", admin: { width: "50%" } },
          ],
        },
        { name: "license_url", type: "text", label: "Ссылка на лицензию", validate: validateOptionalHttpsCmsUrl },
        { name: "attribution", type: "textarea", label: "Строка атрибуции" },
      ],
    },
  ],
  hooks: {
    beforeChange: [
      async ({ data, originalDoc, req }) => {
        if (!data) return data;
        const merged = { ...(originalDoc ?? {}), ...data } as Record<string, unknown>;
        const previousSlot = String(originalDoc?.slot_key ?? "").trim();
        const nextSlot = String(merged.slot_key ?? "").trim();
        if (previousSlot && previousSlot !== nextSlot) {
          const references = await req.payload.find({
            collection: "page-blocks",
            overrideAccess: true,
            where: { media_slot: { equals: previousSlot } },
            limit: 1,
            pagination: false,
          });
          if (references.totalDocs > 0) {
            throw new Error("Нельзя менять ключ медиа, пока он используется блоком страницы");
          }
        }
        const status = String(merged.status ?? "draft");
        const kind = String(merged.kind ?? "image");
        const rightsStatus = String(merged.rights_status ?? "review");
        const verifiedAt = String(merged.verified_at ?? "").trim();
        const sourceUrl = String(merged.source_url ?? "").trim();
        const license = String(merged.license ?? "").trim();
        const licenseUrl = String(merged.license_url ?? "").trim();
        const attribution = String(merged.attribution ?? "").trim();
        const author = String(merged.author ?? "").trim();
        const altRu = String(merged.alt_ru ?? "").trim();

        if (status === "published") {
          if (rightsStatus === "review") throw new Error("Нельзя публиковать медиа, пока права не проверены");
          if (kind === "image" && !altRu) throw new Error("Для опубликованного изображения заполните альтернативный текст (RU)");
          if (rightsStatus === "permission" && (!verifiedAt || !sourceUrl || !author)) {
            throw new Error("Для материала по разрешению укажите источник, правообладателя и дату проверки прав");
          }
          if (rightsStatus === "licensed" && (!verifiedAt || !sourceUrl || !license || !licenseUrl || !attribution)) {
            throw new Error("Для материала по свободной лицензии укажите источник, лицензию, ссылку на лицензию, атрибуцию и дату проверки");
          }
        }

        return {
          ...data,
          slot_key: String(merged.slot_key ?? "").trim() || null,
          url: String(merged.url ?? "").trim(),
          source_url: sourceUrl || null,
          license_url: licenseUrl || null,
        };
      },
    ],
    beforeDelete: [
      async ({ id, req }) => {
        const media = await req.payload.findByID({ collection: "site-media", id, overrideAccess: true });
        const slot = String(media?.slot_key ?? "").trim();
        if (!slot) return;
        const references = await req.payload.find({
          collection: "page-blocks",
          overrideAccess: true,
          where: { media_slot: { equals: slot } },
          limit: 1,
          pagination: false,
        });
        if (references.totalDocs > 0) {
          throw new Error("Нельзя удалить медиа, пока его слот используется блоком страницы");
        }
      },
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
