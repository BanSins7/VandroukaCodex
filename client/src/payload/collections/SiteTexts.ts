import type { CollectionConfig } from "payload";
import { writePayloadAudit } from "../audit";
import { revalidatePublicContent } from "../lib/revalidatePublicContent";
import { hiddenSiteTextKeysForAccess, isCmsEditableSiteTextKey } from "../lib/siteTextPolicy";
import { canDeleteContent, canManageContent } from "./contentAccess";

const AREA_OPTIONS = [
  { label: "Общие элементы", value: "global" },
  { label: "Лендинг", value: "landing" },
  { label: "Публичные страницы", value: "public" },
  { label: "Авторизация и регистрация", value: "auth" },
  { label: "Личный кабинет", value: "dashboard" },
  { label: "Поездки", value: "trips" },
  { label: "Платежи и тарифы", value: "billing" },
  { label: "Уведомления", value: "notifications" },
  { label: "Другое", value: "other" },
] as const;

export const SiteTexts: CollectionConfig = {
  slug: "site-texts",
  labels: { singular: "Текст сайта", plural: "Тексты сайта" },
  admin: {
    useAsTitle: "key",
    group: "Настройки сайта",
    defaultColumns: ["key", "area", "status", "updatedAt"],
    description:
      "Редактируемые подписи интерфейса. В черновике сайт использует встроенный текст; после публикации значение из CMS подменяет его без нового деплоя.",
  },
  access: {
    read: ({ req }) => {
      const hiddenKeys = hiddenSiteTextKeysForAccess();
      return req.user
        ? { key: { not_in: hiddenKeys } }
        : { and: [{ status: { equals: "published" } }, { key: { not_in: hiddenKeys } }] };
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
        { label: "Черновик — используется встроенный текст", value: "draft" },
        { label: "Опубликовано — используется текст из CMS", value: "published" },
      ],
      admin: { position: "sidebar" },
    },
    {
      name: "area",
      type: "select",
      label: "Раздел сайта",
      required: true,
      defaultValue: "other",
      options: [...AREA_OPTIONS],
      admin: { position: "sidebar" },
    },
    { name: "updated_by", type: "text", label: "Последний редактор", admin: { readOnly: true, position: "sidebar" } },
    {
      type: "collapsible",
      label: "Привязка текста",
      admin: { initCollapsed: false },
      fields: [
        {
          name: "key",
          type: "text",
          label: "Ключ текста",
          required: true,
          unique: true,
          index: true,
          admin: { description: "Например landing.footerContacts или auth.login.title. Ключ меняйте только если знаете соответствующий i18n-ключ." },
          validate: (value) =>
            isCmsEditableSiteTextKey(String(value ?? ""))
              ? true
              : "Системные тексты BELTRIP Admin не редактируются через контентную CMS.",
        },
        { name: "description", type: "textarea", label: "Где используется", admin: { description: "Служебная заметка для редакторов. На сайте не показывается." } },
      ],
    },
    {
      type: "collapsible",
      label: "Текст на языках",
      admin: { initCollapsed: false },
      fields: [
        {
          type: "tabs",
          tabs: [
            { label: "Русский", fields: [{ name: "value_ru", type: "textarea", label: "Текст (RU)" }] },
            { label: "Беларуская", fields: [{ name: "value_be", type: "textarea", label: "Тэкст (BE)" }] },
            { label: "English", fields: [{ name: "value_en", type: "textarea", label: "Text (EN)" }] },
            { label: "简体中文", fields: [{ name: "value_zh", type: "textarea", label: "文本 (ZH)" }] },
          ],
        },
      ],
    },
  ],
  hooks: {
    beforeChange: [
      ({ data, originalDoc, req }) => {
        if (!data) return data;
        const merged = { ...(originalDoc ?? {}), ...data } as Record<string, unknown>;
        if (String(merged.status ?? "draft") === "published") {
          const hasLocalizedValue = ["value_ru", "value_be", "value_en", "value_zh"]
            .some((key) => String(merged[key] ?? "").trim().length > 0);
          if (!hasLocalizedValue) {
            throw new Error("Перед публикацией текста заполните хотя бы одно языковое значение");
          }
        }
        if (req.user) data.updated_by = (req.user as any).email ?? String((req.user as any).id);
        return data;
      },
    ],
    afterChange: [
      async ({ doc, previousDoc, operation, req }) => {
        await writePayloadAudit(
          req,
          `site-text.${operation}`,
          "site_texts",
          doc.id,
          previousDoc ? { key: previousDoc.key, status: previousDoc.status } : null,
          { key: doc.key, status: doc.status },
        );
        revalidatePublicContent();
        return doc;
      },
    ],
    afterDelete: [
      async ({ doc, req }) => {
        await writePayloadAudit(req, "site-text.delete", "site_texts", doc.id, { key: doc.key }, null);
        revalidatePublicContent();
        return doc;
      },
    ],
  },
};
