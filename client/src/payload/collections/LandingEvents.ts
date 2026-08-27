import type { CollectionConfig } from "payload";
import { writePayloadAudit } from "../audit";
import { revalidatePublicContent } from "../lib/revalidatePublicContent";
import { canDeleteContent, canManageContent } from "./contentAccess";
import { validateCmsPublicAssetUrl, validateOptionalHttpHttpsCmsUrl } from "@/lib/cmsUrl";


function normalizeSlug(value: unknown) {
  return String(value ?? "")
    .toLowerCase()
    .replace(/ё/g, "е")
    .replace(/[^a-zа-я0-9]+/gi, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 100);
}

export const LandingEvents: CollectionConfig = {
  slug: "events",
  labels: { singular: "Событие", plural: "События" },
  admin: {
    useAsTitle: "title",
    group: "Контент сайта",
    defaultColumns: ["title", "event_date", "date_label", "location", "verification_status", "status"],
    description:
      "Календарь BELTRIP. Архив 2024 импортируется из исходного документа без переноса дат. Новые события создавайте здесь, проверяйте дату, место, контакты, фото и только затем публикуйте.",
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
        { label: "Архив", value: "archived" },
      ],
      admin: { position: "sidebar", description: "Публикуйте только после проверки даты, места и фотографии." },
    },
    {
      name: "verification_status",
      type: "select",
      label: "Проверка",
      defaultValue: "needs-review",
      required: true,
      options: [
        { label: "Нужно проверить", value: "needs-review" },
        { label: "Проверено", value: "verified" },
        { label: "Исторический архив", value: "historical" },
      ],
      admin: { position: "sidebar" },
    },
    {
      name: "featured",
      type: "checkbox",
      label: "Показывать на главной",
      defaultValue: false,
      admin: { position: "sidebar", description: "Включайте для ключевых событий, которые нужно выделить на лендинге." },
    },
    { name: "position", type: "number", label: "Позиция", defaultValue: 0, admin: { position: "sidebar" } },

    {
      type: "collapsible",
      label: "Основная информация",
      admin: { initCollapsed: false },
      fields: [
        {
          type: "row",
          fields: [
            { name: "title", type: "text", label: "Название", required: true, admin: { width: "65%" } },
            { name: "category", type: "text", label: "Категория", required: true, admin: { width: "35%" } },
          ],
        },
        {
          name: "slug",
          type: "text",
          label: "Slug",
          unique: true,
          admin: { description: "Можно оставить пустым — адрес сформируется автоматически из названия." },
        },
        { name: "description", type: "textarea", label: "Описание", required: true },
      ],
    },

    {
      type: "collapsible",
      label: "Дата и место",
      admin: { initCollapsed: false },
      fields: [
        {
          type: "row",
          fields: [
            {
              name: "event_date",
              type: "date",
              label: "Дата начала",
              admin: { width: "50%", date: { pickerAppearance: "dayOnly" } },
            },
            {
              name: "event_end_date",
              type: "date",
              label: "Дата окончания",
              admin: { width: "50%", date: { pickerAppearance: "dayOnly" } },
            },
          ],
        },
        {
          name: "date_label",
          type: "text",
          label: "Дата как в источнике",
          admin: {
            description:
              "Для неточной даты оставьте текст источника: «июнь», «последняя декада мая». Старые даты нельзя переносить на новый год без официального подтверждения.",
          },
        },
        { name: "location", type: "text", label: "Место проведения" },
        {
          type: "row",
          fields: [
            { name: "latitude", type: "number", label: "Широта", min: -90, max: 90, admin: { width: "50%" } },
            { name: "longitude", type: "number", label: "Долгота", min: -180, max: 180, admin: { width: "50%" } },
          ],
        },
      ],
    },

    {
      type: "collapsible",
      label: "Организатор и контакты",
      admin: { initCollapsed: true },
      fields: [
        { name: "organizer", type: "text", label: "Организатор" },
        {
          type: "row",
          fields: [
            { name: "phone", type: "text", label: "Телефон", admin: { width: "50%" } },
            { name: "email", type: "email", label: "Email", admin: { width: "50%" } },
          ],
        },
        { name: "contact_info", type: "textarea", label: "Дополнительная контактная информация" },
        {
          type: "row",
          fields: [
            { name: "price", type: "text", label: "Стоимость", admin: { width: "35%" } },
            {
              name: "link",
              type: "text",
              label: "Официальная ссылка",
              validate: validateOptionalHttpHttpsCmsUrl,
              admin: {
                width: "65%",
                description: "Официальная страница мероприятия. Для новых записей предпочтителен HTTPS.",
              },
            },
          ],
        },
      ],
    },

    {
      type: "collapsible",
      label: "Фотография",
      admin: { initCollapsed: false },
      fields: [
        {
          name: "image",
          type: "text",
          label: "Фото",
          required: true,
          validate: (value) => validateCmsPublicAssetUrl(value, true),
          admin: {
            description:
              "URL или внутренний путь к изображению. Для архивного импорта сначала используется фото локации, затем качественный BELTRIP fallback.",
          },
        },
        {
          type: "row",
          fields: [
            {
              name: "photo_source_type",
              type: "select",
              label: "Источник фото",
              defaultValue: "manual",
              options: [
                { label: "Фото карточки каталога", value: "catalog" },
                { label: "Wikimedia / открытая лицензия", value: "wikimedia" },
                { label: "BELTRIP fallback", value: "beltrip-fallback" },
                { label: "Добавлено вручную", value: "manual" },
              ],
              admin: { width: "50%" },
            },
            { name: "photo_catalog_id", type: "text", label: "Карточка-источник", admin: { width: "50%", readOnly: true } },
          ],
        },
        {
          type: "row",
          fields: [
            { name: "photo_attribution", type: "text", label: "Атрибуция фото", admin: { width: "60%" } },
            { name: "photo_license_code", type: "text", label: "Лицензия", admin: { width: "40%" } },
          ],
        },
        { name: "photo_license_url", type: "text", label: "Ссылка на лицензию", validate: validateOptionalHttpHttpsCmsUrl, admin: { readOnly: true } },
        { name: "photo_verified_at", type: "date", label: "Фото проверено", admin: { readOnly: true, date: { pickerAppearance: "dayAndTime" } } },
      ],
    },

    {
      type: "collapsible",
      label: "Источник документа — служебные данные",
      admin: { initCollapsed: true },
      fields: [
        {
          name: "photo_source_url",
          type: "text",
          label: "Внутренний URL источника фото",
          validate: validateOptionalHttpHttpsCmsUrl,
          admin: { readOnly: true, description: "Техническое поле. Не выводится в публичном API." },
        },
        {
          type: "row",
          fields: [
            {
              name: "month_index",
              type: "number",
              label: "Месяц 0–11",
              min: 0,
              max: 11,
              defaultValue: 0,
              admin: { width: "33%", readOnly: true, description: "Для архивных дат без точного дня." },
            },
            { name: "source_year", type: "number", label: "Год источника", admin: { width: "33%", readOnly: true } },
            { name: "source_row", type: "number", label: "Строка источника", admin: { width: "34%", readOnly: true } },
          ],
        },
        { name: "source_document", type: "text", label: "Исходный документ", admin: { readOnly: true } },
        { name: "source_date_raw", type: "text", label: "Дата в источнике (raw)", admin: { readOnly: true } },
        { name: "source_key", type: "text", unique: true, admin: { hidden: true, readOnly: true } },
      ],
    },
  ],
  hooks: {
    beforeChange: [
      ({ data, originalDoc }) => {
        if (!data) return data;
        const merged = { ...(originalDoc ?? {}), ...data } as Record<string, unknown>;
        const title = String(merged.title ?? "");
        const slug = String(merged.slug ?? "").trim() || normalizeSlug(title);
        const eventDate = String(merged.event_date ?? "");
        const calendarMonth = eventDate.match(/^\d{4}-(\d{2})-/)?.[1];
        const parsedMonth = calendarMonth ? Number(calendarMonth) - 1 : Number.NaN;
        const monthIndex = Number.isInteger(parsedMonth) && parsedMonth >= 0 && parsedMonth <= 11
          ? parsedMonth
          : Number(merged.month_index ?? 0);
        const start = eventDate ? new Date(eventDate) : null;
        const end = merged.event_end_date ? new Date(String(merged.event_end_date)) : null;
        if (start && end && !Number.isNaN(start.getTime()) && !Number.isNaN(end.getTime()) && end.getTime() < start.getTime()) {
          throw new Error("Дата окончания не может быть раньше даты начала");
        }

        if (String(merged.status ?? "draft") === "published") {
          if (String(merged.verification_status ?? "needs-review") !== "verified") {
            throw new Error("Перед публикацией событие должно иметь статус «Проверено»");
          }
          if (!eventDate || !String(merged.location ?? "").trim()) {
            throw new Error("Для публикации события укажите точную дату начала и место проведения");
          }
          if (!String(merged.image ?? "").trim()) {
            throw new Error("Для публикации события требуется фотография");
          }
          const photoType = String(merged.photo_source_type ?? "manual");
          const photoVerified = String(merged.photo_verified_at ?? "").trim();
          if (!photoVerified) throw new Error("Перед публикацией подтвердите права на фотографию");
          if (photoType === "catalog" && !String(merged.photo_catalog_id ?? "").trim()) {
            throw new Error("Для фото из каталога должна быть указана карточка-источник");
          }
          if (photoType === "wikimedia" || photoType === "manual") {
            if (!String(merged.photo_source_url ?? "").trim() || !String(merged.photo_license_code ?? "").trim() || !String(merged.photo_attribution ?? "").trim()) {
              throw new Error("Для внешней фотографии укажите источник, лицензию и атрибуцию");
            }
          }
          if (photoType === "beltrip-fallback") {
            throw new Error("BELTRIP fallback предназначен для архива; для публикации выберите подтверждённую фотографию");
          }
        }

        return {
          ...data,
          slug: slug || `event-${Date.now()}`,
          month_index: Math.min(11, Math.max(0, Number.isFinite(monthIndex) ? monthIndex : 0)),
          link: String(merged.link ?? "").trim() || null,
          source_key: String(merged.source_key ?? "").trim() || null,
        };
      },
    ],
    afterChange: [
      async ({ doc, previousDoc, operation, req }) => {
        await writePayloadAudit(
          req,
          `event.${operation}`,
          "events",
          doc.id,
          previousDoc ? { title: previousDoc.title, status: previousDoc.status } : null,
          { title: doc.title, status: doc.status },
        );
        revalidatePublicContent();
        return doc;
      },
    ],
    afterDelete: [
      async ({ doc, req }) => {
        await writePayloadAudit(req, "event.delete", "events", doc.id, { title: doc.title, status: doc.status }, null);
        revalidatePublicContent();
        return doc;
      },
    ],
  },
};
