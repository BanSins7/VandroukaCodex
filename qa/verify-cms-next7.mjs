import fs from "node:fs";

const read = (file) => fs.readFileSync(file, "utf8");
const pages = read("client/src/payload/collections/Pages.ts");
const blocks = read("client/src/payload/collections/PageBlocks.ts");
const media = read("client/src/payload/collections/Media.ts");
const settings = read("client/src/payload/collections/SiteSettings.ts");
const texts = read("client/src/payload/collections/SiteTexts.ts");
const blog = read("client/src/payload/collections/BlogPosts.ts");

const checks = [
  [
    "published pages require SEO title and description",
    pages.includes("Перед публикацией страницы заполните SEO-заголовок") &&
      pages.includes("Перед публикацией страницы заполните SEO-описание"),
  ],
  [
    "published page blocks validate type-specific content and parent publication",
    blocks.includes("Нельзя публиковать блок, пока сама страница остаётся черновиком") &&
      blocks.includes("Перед публикацией FAQ заполните вопрос и ответ") &&
      blocks.includes("Перед публикацией CTA заполните текст и ссылку кнопки"),
  ],
  [
    "pages protect block references on slug changes and delete",
    pages.includes("Нельзя менять slug или язык страницы") &&
      pages.includes("Нельзя удалить страницу, пока к ней привязаны блоки"),
  ],
  [
    "media slots protect page-block references",
    media.includes("Нельзя менять ключ медиа, пока он используется блоком страницы") &&
      media.includes("Нельзя удалить медиа, пока его слот используется блоком страницы"),
  ],
  [
    "published site settings require critical public fields",
    settings.includes("Перед публикацией настроек заполните") &&
      settings.includes('["privacy_email", "email для персональных данных"]') &&
      settings.includes('["seo_description_ru", "SEO-описание RU"]'),
  ],
  [
    "published site text cannot be completely empty",
    texts.includes("hasLocalizedValue") &&
      texts.includes("Перед публикацией текста заполните хотя бы одно языковое значение"),
  ],
  [
    "blog moderation blocks incomplete publication/rejection and revalidates public content",
    blog.includes("Перед публикацией статьи заполните заголовок, короткое описание и текст") &&
      blog.includes("При отклонении статьи укажите причину для автора") &&
      blog.includes('import { revalidatePublicContent }') &&
      (blog.match(/revalidatePublicContent\(\)/g) ?? []).length >= 3,
  ],
  [
    "published image blocks require published rights-cleared media",
    blocks.includes("Для опубликованного блока выберите опубликованное медиа с проверенными правами") &&
      blocks.includes('String(media.rights_status ?? "review") === "review"'),
  ],
];

let failures = 0;
for (const [name, ok] of checks) {
  if (ok) console.log(`PASS ${name}`);
  else {
    failures += 1;
    console.error(`FAIL ${name}`);
  }
}

if (failures > 0) {
  console.error(`CMS next-7 QA failed: ${failures}/${checks.length}`);
  process.exit(1);
}

console.log(`CMS next-7 QA passed: ${checks.length}/${checks.length}`);
