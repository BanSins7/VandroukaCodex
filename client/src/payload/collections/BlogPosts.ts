import type { CollectionConfig } from "payload";
import { writePayloadAudit } from "../audit";

const hasRole = (roles: string[]) => ({ req }: { req: { user?: unknown } }) =>
  roles.includes(String((req.user as { role?: string } | undefined)?.role ?? ""));
const canModerate = hasRole(["superadmin", "admin", "content-manager", "moderator"]);
const immutableAfterSubmission = { update: () => false };

export const BlogPosts: CollectionConfig = {
  slug: "blog-posts",
  admin: {
    useAsTitle: "title",
    group: "Контент",
    description: "Пользовательские статьи блога с ручной модерацией перед публикацией",
    defaultColumns: ["title", "status", "category", "submitted_by_name", "createdAt"],
  },
  labels: {
    singular: "Статья блога",
    plural: "Статьи блога",
  },
  access: {
    read: canModerate,
    create: () => false,
    update: canModerate,
    delete: hasRole(["superadmin", "admin"]),
  },
  hooks: {
    beforeChange: [
      ({ data }) => {
        if (!data) return data;

        const title = String(data.title ?? "");
        const slug =
          String(data.slug ?? "").trim() ||
          title
            .toLowerCase()
            .replace(/ё/g, "е")
            .replace(/[^a-zа-я0-9]+/gi, "-")
            .replace(/^-+|-+$/g, "")
            .slice(0, 80) ||
          `post-${Date.now()}`;

        const content = String(data.content ?? "");
        const words = content.trim().split(/\s+/).filter(Boolean).length;

        return {
          ...data,
          slug,
          reading_time: data.reading_time || Math.max(2, Math.ceil(words / 180)),
          published_at:
            data.status === "approved" && !data.published_at
              ? new Date().toISOString()
              : data.published_at,
        };
      },
    ],
    afterChange: [
      async ({ doc, previousDoc, operation, req }) => {
        if (operation !== "update" || !req.user) return doc;
        await writePayloadAudit(req, "blog.moderate", "blog_posts", doc.id,
          { status: previousDoc?.status, rejection_reason: previousDoc?.rejection_reason },
          { status: doc.status, rejection_reason: doc.rejection_reason });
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
        description: "Поставьте 'Опубликовано', чтобы статья появилась в блоге.",
      },
    },
    {
      name: "featured",
      type: "checkbox",
      label: "Показывать в избранном",
      defaultValue: false,
      admin: { position: "sidebar" },
    },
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
    },
    { name: "title", type: "text", label: "Заголовок", required: true, access: immutableAfterSubmission, admin: { readOnly: true } },
    { name: "slug", type: "text", label: "Slug", unique: true, access: immutableAfterSubmission, admin: { readOnly: true } },
    {
      name: "excerpt",
      type: "textarea",
      label: "Короткое описание",
      required: true,
      maxLength: 240,
      access: immutableAfterSubmission,
      admin: { readOnly: true },
    },
    {
      name: "content",
      type: "textarea",
      label: "Текст статьи",
      required: true,
      access: immutableAfterSubmission,
      admin: {
        readOnly: true,
        description: "Поддерживаются простые абзацы, заголовки через ## и списки через '- '.",
      },
    },
    {
      name: "cover_image",
      type: "text",
      label: "Обложка URL",
      defaultValue: "https://images.unsplash.com/photo-1500530855697-b586d89ba3ee?w=1200&q=80",
      access: immutableAfterSubmission,
      admin: { readOnly: true },
    },
    {
      name: "tags",
      type: "textarea",
      label: "Теги",
      defaultValue: "",
      access: immutableAfterSubmission,
      admin: {
        readOnly: true,
        description: "Теги через запятую, например: Минск, кафе, маршрут",
      },
    },
    {
      name: "submitted_by_id",
      type: "text",
      label: "ID автора",
      required: true,
      access: immutableAfterSubmission,
      admin: { readOnly: true, position: "sidebar" },
    },
    {
      name: "submitted_by_name",
      type: "text",
      label: "Автор",
      required: true,
      access: immutableAfterSubmission,
      admin: { readOnly: true, position: "sidebar" },
    },
    {
      name: "submitted_by_email",
      type: "email",
      label: "Email автора",
      required: true,
      access: immutableAfterSubmission,
      admin: { readOnly: true, position: "sidebar" },
    },
    {
      name: "author_role",
      type: "text",
      label: "Подпись автора",
      defaultValue: "Путешественник Vandrouka",
      access: immutableAfterSubmission,
      admin: { readOnly: true },
    },
    {
      name: "reading_time",
      type: "number",
      label: "Время чтения, мин",
      min: 1,
      access: immutableAfterSubmission,
      admin: { position: "sidebar", readOnly: true },
    },
    {
      name: "published_at",
      type: "date",
      label: "Дата публикации",
      admin: {
        position: "sidebar",
        date: { pickerAppearance: "dayAndTime" },
      },
    },
    {
      name: "rejection_reason",
      type: "textarea",
      label: "Причина отклонения",
      admin: {
        condition: (data) => data?.status === "rejected",
      },
    },
  ],
};
