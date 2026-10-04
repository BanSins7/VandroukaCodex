import type { CollectionConfig } from "payload";
import { writePayloadAudit } from "../audit";
import { revalidatePublicContent } from "../lib/revalidatePublicContent";
import { canManageContent } from "./contentAccess";
import { ROLE_SETS, roleAllowed } from "@/admin/rolePolicy";
import { validateCmsPublicAssetUrl, validateOptionalHttpsCmsUrl } from "@/lib/cmsUrl";

export const SiteSettings: CollectionConfig = {
  slug: "site-settings",
  labels: { singular: "Настройки сайта", plural: "Настройки сайта" },
  admin: {
    useAsTitle: "site_name",
    group: "Настройки сайта",
    defaultColumns: ["site_name", "status", "updatedAt"],
    description:
      "Основные настройки BELTRIP. Контакты, реквизиты, медиа и SEO сгруппированы отдельно. Загружаемые файлы сохраняются в постоянное CMS-хранилище.",
  },
  access: {
    read: ({ req }) => (req.user ? true : { status: { equals: "published" } }),
    create: async ({ req }) => {
      const role = (req.user as { role?: string } | undefined)?.role;
      if (!roleAllowed(role, ROLE_SETS.content)) return false;
      const existing = await req.payload.find({
        collection: "site-settings",
        where: { singleton_key: { equals: "main" } },
        limit: 1,
        depth: 0,
        overrideAccess: true,
      });
      return existing.totalDocs === 0;
    },
    update: canManageContent,
    delete: () => false,
  },
  fields: [
    { name: "singleton_key", type: "text", required: true, unique: true, defaultValue: "main", admin: { hidden: true } },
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
      type: "collapsible",
      label: "Бренд",
      admin: { initCollapsed: false },
      fields: [
        {
          type: "row",
          fields: [
            { name: "site_name", type: "text", label: "Название продукта", required: true, defaultValue: "BELTRIP", admin: { width: "35%" } },
            {
              name: "logo_url",
              type: "text",
              label: "Логотип",
              required: true,
              validate: (value) => validateCmsPublicAssetUrl(value, true),
              defaultValue: "/beltrip-logo.png",
              custom: { uploadKind: "image" },
              admin: {
                width: "65%",
                description: "Загрузите изображение или укажите безопасный внутренний путь / HTTPS URL.",
                components: { Field: "@/payload/components/UploadableUrlField" },
              },
            },
          ],
        },
      ],
    },
    {
      type: "collapsible",
      label: "Контакты",
      admin: { initCollapsed: false },
      fields: [
        {
          type: "row",
          fields: [
            { name: "contact_email", type: "email", label: "Основной email", defaultValue: "beltripplanner@gmail.com", admin: { width: "50%" } },
            { name: "info_email", type: "email", label: "Информационный email", defaultValue: "beltripplanner@gmail.com", admin: { width: "50%" } },
          ],
        },
        {
          type: "row",
          fields: [
            { name: "support_email", type: "email", label: "Поддержка", defaultValue: "beltripplanner@gmail.com", admin: { width: "50%" } },
            { name: "privacy_email", type: "email", label: "Персональные данные", defaultValue: "privacy@beltripplanner.com", admin: { width: "50%" } },
          ],
        },
        {
          type: "row",
          fields: [
            { name: "legal_email", type: "email", label: "Юридические вопросы", defaultValue: "beltripplanner@gmail.com", admin: { width: "50%" } },
            { name: "phone", type: "text", label: "Телефон", defaultValue: "+375 29 1273222", admin: { width: "50%" } },
          ],
        },
        { name: "address", type: "text", label: "Фактический/почтовый адрес", admin: { description: "Для WebPay укажите полный адрес и страну: Республика Беларусь." } },
        { name: "hours", type: "text", label: "Режим работы", admin: { description: "Обязательная публичная информация для проверки платёжного сайта." } },
      ],
    },
    {
      type: "collapsible",
      label: "Реквизиты",
      admin: { initCollapsed: true },
      fields: [
        { name: "company_legal_name", type: "text", label: "Официальное наименование организации", defaultValue: "Самозанятый Гюрханель Ю.А." },
        {
          type: "row",
          fields: [
            { name: "unp", type: "text", label: "УНП", defaultValue: "KB1657786", admin: { width: "30%" } },
            { name: "legal_address", type: "text", label: "Юридический адрес", admin: { width: "70%", description: "Полный адрес с указанием Республики Беларусь, если применимо к статусу исполнителя." } },
          ],
        },
        { name: "registration_info", type: "textarea", label: "Сведения о государственной регистрации", admin: { description: "Орган, дата, номер регистрации/свидетельства — заполните в объёме, применимом к статусу исполнителя." } },
      ],
    },
    {
      type: "collapsible",
      label: "Медиа",
      admin: { initCollapsed: true },
      fields: [
        {
          type: "row",
          fields: [
            { name: "hero_summer_video", type: "text", label: "Летнее видео", validate: (value) => validateCmsPublicAssetUrl(value, true), defaultValue: "/hero-summer.webm", custom: { uploadKind: "video" }, admin: { width: "50%", description: "Загрузите MP4/WebM или укажите путь / HTTPS URL.", components: { Field: "@/payload/components/UploadableUrlField" } } },
            { name: "hero_winter_video", type: "text", label: "Зимнее видео", validate: (value) => validateCmsPublicAssetUrl(value, true), defaultValue: "/hero-winter.webm", custom: { uploadKind: "video" }, admin: { width: "50%", description: "Загрузите MP4/WebM или укажите путь / HTTPS URL.", components: { Field: "@/payload/components/UploadableUrlField" } } },
          ],
        },
        { name: "default_og_image", type: "text", label: "Изображение для соцсетей", validate: (value) => validateCmsPublicAssetUrl(value, true), defaultValue: "/opengraph-image", custom: { uploadKind: "image" }, admin: { description: "Загрузите изображение или укажите путь / HTTPS URL.", components: { Field: "@/payload/components/UploadableUrlField" } } },
      ],
    },
    {
      type: "collapsible",
      label: "SEO по умолчанию",
      admin: { initCollapsed: true },
      fields: [
        {
          type: "tabs",
          tabs: [
            { label: "Русский", fields: [{ name: "seo_title_ru", type: "text", label: "Заголовок сайта (RU)", maxLength: 125 }, { name: "seo_description_ru", type: "textarea", label: "Описание сайта (RU)" }] },
            { label: "Беларуская", fields: [{ name: "seo_title_be", type: "text", label: "Загаловак сайта (BE)", maxLength: 125 }, { name: "seo_description_be", type: "textarea", label: "Апісанне сайта (BE)" }] },
            { label: "English", fields: [{ name: "seo_title_en", type: "text", label: "Site title (EN)", maxLength: 125 }, { name: "seo_description_en", type: "textarea", label: "Site description (EN)" }] },
            { label: "简体中文", fields: [{ name: "seo_title_zh", type: "text", label: "网站标题 (ZH)", maxLength: 125 }, { name: "seo_description_zh", type: "textarea", label: "网站描述 (ZH)" }] },
          ],
        },
      ],
    },
    {
      type: "collapsible",
      label: "Подвал и разработчик",
      admin: { initCollapsed: true },
      fields: [
        { name: "footer_copyright", type: "text", label: "Правообладатель", defaultValue: "BELTRIP · Самозанятый Гюрханель Ю.А." },
        {
          type: "row",
          fields: [
            { name: "developer_name", type: "text", label: "Разработчик", defaultValue: "dioxoid.com", admin: { width: "35%" } },
            { name: "developer_url", type: "text", label: "Сайт разработчика", validate: validateOptionalHttpsCmsUrl, defaultValue: "https://dioxoid.com", admin: { width: "65%" } },
          ],
        },
      ],
    },

  ],
  hooks: {
    beforeValidate: [({ data }) => ({ ...(data ?? {}), singleton_key: "main" })],
    beforeChange: [
      ({ data, originalDoc }) => {
        if (!data) return data;
        const merged = { ...(originalDoc ?? {}), ...data } as Record<string, unknown>;
        if (String(merged.status ?? "draft") !== "published") return data;

        const required: Array<[string, string]> = [
          ["site_name", "название продукта"],
          ["logo_url", "логотип"],
          ["contact_email", "основной email"],
          ["privacy_email", "email для персональных данных"],
          ["legal_email", "email для юридических вопросов"],
          ["phone", "телефон"],
          ["company_legal_name", "официальное наименование"],
          ["unp", "УНП"],
          ["default_og_image", "изображение для соцсетей"],
          ["seo_title_ru", "SEO-заголовок RU"],
          ["seo_description_ru", "SEO-описание RU"],
        ];
        const missing = required.filter(([key]) => !String(merged[key] ?? "").trim()).map(([, label]) => label);
        if (missing.length > 0) {
          throw new Error(`Перед публикацией настроек заполните: ${missing.join(", ")}`);
        }
        return data;
      },
    ],
    afterChange: [
      async ({ doc, previousDoc, operation, req }) => {
        await writePayloadAudit(
          req,
          `site-settings.${operation}`,
          "site_settings",
          doc.id,
          previousDoc ? { site_name: previousDoc.site_name, status: previousDoc.status } : null,
          { site_name: doc.site_name, status: doc.status },
        );
        revalidatePublicContent();
        return doc;
      },
    ],
  },
};
