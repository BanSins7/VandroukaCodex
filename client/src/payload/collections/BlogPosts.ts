import type { CollectionConfig } from "payload";
import { writePayloadAudit } from "../audit";
import { revalidatePublicContent } from "../lib/revalidatePublicContent";
import { canDeleteContent, canManageContent, canModerateContent } from "./contentAccess";
import { validateCmsPublicAssetUrl } from "@/lib/cmsUrl";

export const BlogPosts: CollectionConfig = {
  slug: "blog-posts",
  admin: {
    useAsTitle: "title",
    group: "Контент сайта",
    description: "Статьи блога BELTRIP. Старые статьи из public.blog_posts импортируются сюда при admin:sync-site-content. Если после синхронизации список пуст, в исходной базе действительно нет статей; новые пользовательские материалы появляются здесь со статусом «На проверке».",
    defaultColumns: ["title", "status", "category", "submitted_by_name", "createdAt"],
  },
  labels: {
    singular: "Статья блога",
    plural: "Статьи блога",
  },
  access: {
    read: canModerateContent,
    create: canManageContent,
    update: canManageContent,
    delete: canDeleteContent,
  },
  hooks: {
    beforeChange: [
      ({ data, originalDoc }) => {
        if (!data) return data;
        const merged = { ...(originalDoc ?? {}), ...data } as Record<string, unknown>;

        const title = String(merged.title ?? "");
        const slug =
          String(merged.slug ?? "").trim() ||
          title
            .toLowerCase()
            .replace(/ё/g, "е")
            .replace(/[^a-zа-я0-9]+/gi, "-")
            .replace(/^-+|-+$/g, "")
            .slice(0, 80) ||
          `post-${Date.now()}`;

        const content = String(merged.content ?? "");
        const words = content.trim().split(/\s+/).filter(Boolean).length;
        const contentChanged = Object.prototype.hasOwnProperty.call(data, "content");
        const readingTimeProvided = Object.prototype.hasOwnProperty.call(data, "reading_time");
        const readingTime = readingTimeProvided
          ? data.reading_time
          : contentChanged
            ? Math.max(2, Math.ceil(words / 180))
            : merged.reading_time || Math.max(2, Math.ceil(words / 180));
        const status = String(merged.status ?? "pending");
        const excerpt = String(merged.excerpt ?? "").trim();
        const coverImage = String(merged.cover_image ?? "").trim();
        const rejectionReason = String(merged.rejection_reason ?? "").trim();
        if (status === "approved") {
          if (!title.trim() || !excerpt || !content.trim()) {
            throw new Error("Перед публикацией статьи заполните заголовок, короткое описание и текст");
          }
          if (!coverImage) throw new Error("Перед публикацией статьи добавьте обложку");
        }
        if (status === "rejected" && !rejectionReason) {
          throw new Error("При отклонении статьи укажите причину для автора");
        }
        const publishedAt = status === "approved" && !merged.published_at
          ? new Date().toISOString()
          : merged.published_at;

        return {
          ...data,
          slug,
          reading_time: readingTime,
          published_at: publishedAt,
        };
      },
    ],
    afterChange: [
      async ({ doc, previousDoc, operation, req }) => {
        if (!req.user) {
          revalidatePublicContent();
          return doc;
        }
        const before = previousDoc ? {
          title: previousDoc.title,
          slug: previousDoc.slug,
          status: previousDoc.status,
          category: previousDoc.category,
          rejection_reason: previousDoc.rejection_reason,
        } : null;
        const after = {
          title: doc.title,
          slug: doc.slug,
          status: doc.status,
          category: doc.category,
          rejection_reason: doc.rejection_reason,
        };
        await writePayloadAudit(
          req,
          operation === "create" ? "blog.create" : "blog.update",
          "blog_posts",
          doc.id,
          before,
          after,
        );
        revalidatePublicContent();
        return doc;
      },
    ],
    afterDelete: [
      async ({ doc, req }) => {
        if (req.user) {
          await writePayloadAudit(
            req,
            "blog.delete",
            "blog_posts",
            doc.id,
            { title: doc.title, slug: doc.slug, status: doc.status, category: doc.category },
            null,
          );
        }
        revalidatePublicContent();
        return doc;
      },
    ],
  },
  fields: [
    {
      name: "status",
      type: "select",
      label: "Статус публикации",
      defaultValue: "pending",
      required: true,
      options: [
        { label: "На проверке", value: "pending" },
        { label: "Опубликовано", value: "approved" },
        { label: "Отклонено", value: "rejected" },
      ],
      admin: {
        position: "sidebar",
        description: "Поставьте «Опубликовано», когда статья полностью проверена.",
      },
    },
    {
      name: "source_locale",
      type: "select",
      label: "Язык оригинала",
      required: true,
      defaultValue: "ru",
      options: [
        { label: "Русский", value: "ru" },
        { label: "Беларуская", value: "be" },
        { label: "English", value: "en" },
        { label: "简体中文", value: "zh" },
      ],
      admin: { position: "sidebar", description: "Материал показывается на языке оригинала до подтверждения других переводов." },
    },
    {
      name: "featured",
      type: "checkbox",
      label: "Показывать в избранном",
      defaultValue: false,
      admin: { position: "sidebar", description: "Выделяет материал среди обычных публикаций." },
    },
    {
      name: "reading_time",
      type: "number",
      label: "Время чтения, мин",
      min: 1,
      admin: { position: "sidebar", description: "Если оставить пустым, рассчитается автоматически." },
    },
    {
      name: "published_at",
      type: "date",
      label: "Дата публикации",
      admin: { position: "sidebar", date: { pickerAppearance: "dayAndTime" } },
    },
    {
      name: "submitted_by_name",
      type: "text",
      label: "Автор",
      required: true,
      defaultValue: "Редакция BELTRIP",
      admin: { position: "sidebar" },
    },
    {
      name: "submitted_by_email",
      type: "email",
      label: "Email автора",
      required: true,
      defaultValue: "cms@vandrouka.local",
      admin: { position: "sidebar" },
    },
    {
      name: "submitted_by_id",
      type: "text",
      label: "ID автора",
      required: true,
      defaultValue: "cms",
      admin: { position: "sidebar", readOnly: true },
    },

    {
      type: "collapsible",
      label: "Материал",
      admin: { initCollapsed: false },
      fields: [
        {
          type: "row",
          fields: [
            { name: "title", type: "text", label: "Заголовок", required: true, admin: { width: "65%" } },
            {
              name: "category",
              type: "select",
              label: "Категория",
              required: true,
              defaultValue: "tips",
              options: [
                { label: "Маршруты", value: "routes" },
                { label: "Советы", value: "tips" },
                { label: "Культура", value: "culture" },
                { label: "Природа", value: "nature" },
                { label: "Еда", value: "food" },
                { label: "История", value: "history" },
              ],
              admin: { width: "35%" },
            },
          ],
        },
        {
          name: "slug",
          type: "text",
          label: "Slug",
          unique: true,
          admin: { description: "Можно оставить пустым — адрес сформируется автоматически." },
        },
        { name: "excerpt", type: "textarea", label: "Короткое описание", required: true, maxLength: 240 },
        {
          name: "content",
          type: "textarea",
          label: "Текст статьи",
          required: true,
          admin: { description: "Поддерживаются абзацы, заголовки через ## и списки через «- »." },
        },
      ],
    },

    {
      type: "collapsible",
      label: "Переводы BE / EN / ZH / RU",
      admin: { initCollapsed: true },
      fields: [
        {
          name: "translations",
          type: "json",
          label: "Проверенные языковые версии",
          admin: {
            description: "Объект по кодам языков. Каждая версия: title, excerpt, content, tags, authorRole и sourceDigest. Не публикуется без полного текста и совпадающего SHA-256 оригинала. Пользовательские тексты не переводятся автоматически.",
          },
        },
      ],
    },
    {
      type: "collapsible",
      label: "Оформление и метаданные",
      admin: { initCollapsed: true },
      fields: [
        {
          name: "cover_image",
          type: "text",
          label: "Обложка",
          validate: (value) => validateCmsPublicAssetUrl(value, true),
          defaultValue: "https://images.unsplash.com/photo-1500530855697-b586d89ba3ee?w=1200&q=80",
          custom: { uploadKind: "image" },
          admin: {
            description: "Загрузите изображение или укажите внутренний путь / HTTPS URL.",
            components: { Field: "@/payload/components/UploadableUrlField" },
          },
        },
        { name: "tags", type: "textarea", label: "Теги", defaultValue: "", admin: { description: "Через запятую: Минск, кафе, маршрут." } },
        { name: "author_role", type: "text", label: "Подпись автора", defaultValue: "Путешественник BELTRIP" },
      ],
    },

    {
      type: "collapsible",
      label: "Модерация",
      admin: { initCollapsed: false, condition: (data) => data?.status === "rejected" },
      fields: [
        {
          name: "rejection_reason",
          type: "textarea",
          label: "Причина отклонения",
          admin: { description: "Укажите конкретно, что нужно исправить автору." },
        },
      ],
    },
  ],
};
