import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const read = (file) => fs.readFileSync(path.join(root, file), "utf8");
const checks = [];
function check(label, condition) {
  checks.push({ label, ok: Boolean(condition) });
}

const browser = read("client/src/payload/components/ResourceBrowser.tsx");
const css = read("client/src/payload/styles/admin.css");
const config = read("client/src/payload/payload.config.ts");
const catalogRoute = read("client/src/app/api/admin/content/catalog/route.ts");
const landingEvents = read("client/src/payload/collections/LandingEvents.ts");
const pageBlocks = read("client/src/payload/collections/PageBlocks.ts");
const pages = read("client/src/payload/collections/Pages.ts");
const blog = read("client/src/payload/collections/BlogPosts.ts");
const media = read("client/src/payload/collections/Media.ts");
const siteLinks = read("client/src/payload/collections/SiteLinks.ts");
const siteTexts = read("client/src/payload/collections/SiteTexts.ts");
const siteSettings = read("client/src/payload/collections/SiteSettings.ts");

check("Operational tables use curated preferred columns", browser.includes("const preferredColumns") && browser.includes('catalog: ["name", "category", "city", "region"'));
check("Operational booleans use explicit switch controls", browser.includes('className={`vandrouka-switch-control') && browser.includes('role="switch"'));
check("Catalog themes use multi-select chips", browser.includes("const THEME_OPTIONS") && browser.includes("vandrouka-choice-grid"));
check("Editor actions are grouped in a sticky action bar", browser.includes("vandrouka-editor-actions") && css.includes(".vandrouka-editor-actions"));
check("Catalog publication is a single status control", browser.includes("Статус «Опубликовано» автоматически включает карточку") && !browser.includes('key: "is_active", label: "Показывать карточку пользователям"'));
check("Catalog editor keeps address/source while simplifying visiting data", browser.includes('key: "address"') && browser.includes('key: "duration_range"') && browser.includes('key: "source_reference"') && browser.includes('key: "source_url"') && !browser.includes('key: "geocoding_source", label: "Источник координат"'));
check("Catalog editor shows current photo", browser.includes("function CatalogCurrentPhoto"));
check("Catalog create API accepts full manual card fields", catalogRoute.includes("address:") && catalogRoute.includes("workingHours:") && catalogRoute.includes("sourceReference:") && catalogRoute.includes("sourceUrl:"));
const catalogPatch = read("client/src/app/api/admin/content/catalog/[id]/route.ts");
check("Manual catalog publication requires a verified photo", catalogPatch.includes("Перед публикацией выберите и подтвердите фотографию") && catalogPatch.includes("photo_approved"));
check("Native Payload checkboxes are styled as switches", css.includes(".field-type.checkbox .checkbox-input__input") && css.includes(".checkbox-input--checked .checkbox-input__input::after"));
check("Payload save/document controls are aligned", css.includes(".doc-controls__controls") && css.includes("min-height: 38px"));
check("Events editor is grouped", (landingEvents.match(/type: "collapsible"/g) ?? []).length >= 5);
check("Page blocks editor is grouped", (pageBlocks.match(/type: "collapsible"/g) ?? []).length >= 4);
check("Pages editor separates content and SEO", (pages.match(/type: "collapsible"/g) ?? []).length >= 2 && pages.includes('label: "SEO"'));
check("Blog editor separates material and metadata", (blog.match(/type: "collapsible"/g) ?? []).length >= 3);
check("Media editor separates file, alt text and rights", (media.match(/type: "collapsible"/g) ?? []).length >= 3);
check("Menu links use language tabs", siteLinks.includes('type: "tabs"') && siteLinks.includes('label: "Куда ведёт"'));
check("Site texts are grouped", (siteTexts.match(/type: "collapsible"/g) ?? []).length >= 2);
check("Site settings are grouped into operator-friendly sections", (siteSettings.match(/type: "collapsible"/g) ?? []).length >= 6);
check("Legacy CMS collections are not registered", !/(Participants|Championships|JuryMembers|Opportunities|FaqItems)/.test(config));

const failed = checks.filter((item) => !item.ok);
for (const item of checks) console.log(`${item.ok ? "PASS" : "FAIL"}  ${item.label}`);
if (failed.length) {
  console.error(`\nAdmin CMS UX QA failed: ${failed.length}/${checks.length}`);
  process.exit(1);
}
console.log(`\nAdmin CMS UX QA passed: ${checks.length}/${checks.length}`);
