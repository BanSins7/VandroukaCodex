import type { CollectionConfig } from "payload";
import { writePayloadAudit } from "../audit";
import { revalidatePublicContent } from "../lib/revalidatePublicContent";
import { canDeleteContent, canManageContent } from "./contentAccess";
import { validateCmsActionHref, validateCmsRichTextLinks } from "@/lib/cmsUrl";

const PAGE_LOCALES = [
  { label: "Русский", value: "ru" },
  { label: "Беларуская", value: "be" },
  { label: "English", value: "en" },
  { label: "简体中文", value: "zh" },
] as const;

function normalizedSlug(value: unknown) {
  return String(value ?? "")
    .trim()
    .toLowerCase()
    .replace(/^\/+|\/+$/g, "")
    .replace(/[^a-z0-9-]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function richTextHasContent(value: unknown): boolean {
  if (!value || typeof value !== "object") return false;
  const node = value as Record<string, unknown>;
  if (typeof node.text === "string" && node.text.trim().length > 0) return true;
  if (node.root && typeof node.root === "object" && richTextHasContent(node.root)) return true;
  return Array.isArray(node.children) && node.children.some((child) => richTextHasContent(child));
}


export const PageBlocks: CollectionConfig = {
  slug: "page-blocks",
  labels: { singular: "Блок страницы", plural: "Блоки страниц" },
  admin: {
    useAsTitle: "title",
    group: "Контент сайта",
    defaultColumns: ["page_slug", "locale", "kind", "title", "position", "status", "updatedAt"],
    description:
      "Необязательные дополнительные секции публичных страниц. Пустой список здесь нормален: блоки нужны только когда требуется добавить новый текстовый раздел, FAQ, изображение или CTA поверх основной страницы. Язык, тип, порядок и публикация собраны в правой панели.",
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
      label: "Публикация",
      required: true,
      defaultValue: "draft",
      options: [
        { label: "Черновик", value: "draft" },
        { label: "Опубликовано", value: "published" },
      ],
      admin: { position: "sidebar", description: "Пока блок не готов, оставьте его черновиком." },
    },
    {
      name: "locale",
      type: "select",
      label: "Язык",
      required: true,
      defaultValue: "ru",
      options: [...PAGE_LOCALES],
      admin: { position: "sidebar" },
    },
    {
      name: "kind",
      type: "select",
      label: "Тип блока",
      required: true,
      defaultValue: "section",
      options: [
        { label: "Текстовый раздел", value: "section" },
        { label: "Выделенный блок", value: "callout" },
        { label: "Изображение + текст", value: "image" },
        { label: "Призыв к действию", value: "cta" },
        { label: "Вопрос / ответ", value: "faq" },
      ],
      admin: { position: "sidebar", description: "От типа зависит набор полей слева." },
    },
    {
      name: "position",
      type: "number",
      label: "Порядок",
      required: true,
      defaultValue: 0,
      min: 0,
      admin: { position: "sidebar", description: "Меньшее число показывается выше." },
    },
    {
      name: "updated_by",
      type: "text",
      label: "Последний редактор",
      admin: { readOnly: true, position: "sidebar" },
    },

    {
      type: "collapsible",
      label: "Где показывать блок",
      admin: { initCollapsed: false },
      fields: [
        {
          type: "row",
          fields: [
            {
              name: "page_slug",
              type: "text",
              label: "Страница (slug)",
              required: true,
              index: true,
              admin: { description: "Укажите slug существующей страницы. Можно использовать и новую страницу, созданную в разделе «Страницы сайта»." },
            },
            {
              name: "eyebrow",
              type: "text",
              label: "Надзаголовок",
              admin: { description: "Необязательная короткая подпись над заголовком." },
            },
          ],
        },
      ],
    },
    {
      type: "collapsible",
      label: "Содержание блока",
      admin: { initCollapsed: false },
      fields: [
        { name: "title", type: "text", label: "Заголовок", maxLength: 160 },
        {
          name: "body",
          type: "richText",
          label: "Текст",
          validate: validateCmsRichTextLinks,
          admin: { description: "Для FAQ заголовок используется как вопрос, а это поле — как ответ." },
        },
      ],
    },
    {
      type: "collapsible",
      label: "Изображение",
      admin: { initCollapsed: false, condition: (data) => data?.kind === "image" },
      fields: [
        {
          name: "media_slot",
          type: "text",
          label: "Медиа-слот",
          admin: { description: "Ключ из раздела «Медиатека», например page.about.hero." },
        },
      ],
    },
    {
      type: "collapsible",
      label: "Кнопка",
      admin: { initCollapsed: false, condition: (data) => data?.kind === "cta" || Boolean(data?.cta_label || data?.cta_href) },
      fields: [
        {
          type: "row",
          fields: [
            { name: "cta_label", type: "text", label: "Текст кнопки" },
            { name: "cta_href", type: "text", label: "Ссылка кнопки", validate: validateCmsActionHref },
          ],
        },
        {
          name: "cta_external",
          type: "checkbox",
          label: "Открывать ссылку в новой вкладке",
          defaultValue: false,
          admin: { description: "Для внешнего сайта обычно включается; внутренние страницы BELTRIP лучше открывать в той же вкладке." },
        },
      ],
    },
  ],
  hooks: {
    beforeValidate: [
      ({ data, originalDoc }) => {
        if (!data) return data;
        const merged = { ...(originalDoc ?? {}), ...data } as Record<string, unknown>;
        return {
          ...data,
          page_slug: normalizedSlug(merged.page_slug),
          locale: String(merged.locale ?? "ru"),
          media_slot: String(merged.media_slot ?? "").trim() || null,
          cta_href: String(merged.cta_href ?? "").trim() || null,
        };
      },
    ],
    beforeChange: [
      async ({ data, originalDoc, req }) => {
        if (!data) return data;
        const merged = { ...(originalDoc ?? {}), ...data } as Record<string, unknown>;
        const pageSlug = normalizedSlug(merged.page_slug);
        const locale = String(merged.locale ?? "ru");
        const pageResult = await req.payload.find({
          collection: "pages",
          overrideAccess: true,
          where: { and: [{ slug: { equals: pageSlug } }, { locale: { equals: locale } }] },
          limit: 1,
          pagination: false,
        });
        if (pageResult.docs.length === 0) {
          throw new Error(`Страница «${pageSlug}» для языка ${locale.toUpperCase()} не существует. Сначала создайте страницу.`);
        }

        const kind = String(merged.kind ?? "section");
        const status = String(merged.status ?? "draft");
        const title = String(merged.title ?? "").trim();
        const ctaLabel = String(merged.cta_label ?? "").trim();
        const ctaHref = String(merged.cta_href ?? "").trim();
        const bodyHasContent = richTextHasContent(merged.body);

        if (status === "published" && String((pageResult.docs[0] as { status?: unknown }).status ?? "draft") !== "published") {
          throw new Error("Нельзя публиковать блок, пока сама страница остаётся черновиком");
        }
        if (status === "published" && (kind === "section" || kind === "callout") && !title && !bodyHasContent) {
          throw new Error("Перед публикацией текстового блока добавьте заголовок или текст");
        }
        if (status === "published" && kind === "faq" && (!title || !bodyHasContent)) {
          throw new Error("Перед публикацией FAQ заполните вопрос и ответ");
        }
        if (status === "published" && kind === "cta" && (!ctaLabel || !ctaHref)) {
          throw new Error("Перед публикацией CTA заполните текст и ссылку кнопки");
        }

        if (kind === "image") {
          const slot = String(merged.media_slot ?? "").trim();
          if (!slot) throw new Error("Для блока с изображением выберите медиа-слот");
          const mediaResult = await req.payload.find({
            collection: "site-media",
            overrideAccess: true,
            where: { slot_key: { equals: slot } },
            limit: 1,
            pagination: false,
          });
          if (mediaResult.docs.length === 0) {
            throw new Error(`Медиа-слот «${slot}» не найден. Сначала создайте запись в «Медиатеке».`);
          }
          if (status === "published") {
            const media = mediaResult.docs[0] as { status?: unknown; rights_status?: unknown; url?: unknown };
            if (String(media.status ?? "draft") !== "published" || String(media.rights_status ?? "review") === "review" || !String(media.url ?? "").trim()) {
              throw new Error("Для опубликованного блока выберите опубликованное медиа с проверенными правами");
            }
          }
        }
        if (req.user) data.updated_by = (req.user as { email?: string; id?: string | number }).email ?? String((req.user as { id?: string | number }).id ?? "");
        return data;
      },
    ],
    afterChange: [
      async ({ doc, previousDoc, operation, req }) => {
        await writePayloadAudit(
          req,
          `page-block.${operation}`,
          "page_blocks",
          doc.id,
          previousDoc ? { page_slug: previousDoc.page_slug, locale: previousDoc.locale, title: previousDoc.title } : null,
          { page_slug: doc.page_slug, locale: doc.locale, title: doc.title },
        );
        revalidatePublicContent();
        return doc;
      },
    ],
    afterDelete: [
      async ({ doc, req }) => {
        await writePayloadAudit(req, "page-block.delete", "page_blocks", doc.id, {
          page_slug: doc.page_slug,
          locale: doc.locale,
          title: doc.title,
        }, null);
        revalidatePublicContent();
        return doc;
      },
    ],
  },
};
