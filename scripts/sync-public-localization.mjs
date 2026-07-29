import fs from "node:fs";
import path from "node:path";

const ROOT = process.cwd();
const LOCALES = ["ru", "en", "be", "zh"];
const LANDING_KEYS = [
  "header",
  "hero",
  "section2",
  "section3",
  "events",
  "journal",
  "footer",
  "article",
  "event",
  "languageSwitcher",
  "flow",
  "landingAuth",
];

const resources = {};
for (const locale of LOCALES) {
  const source = JSON.parse(
    fs.readFileSync(
      path.join(ROOT, "client", "src", "i18n", "locales", locale, "translation.json"),
      "utf8",
    ),
  );
  resources[locale] = {
    translation: Object.fromEntries(
      LANDING_KEYS.map((key) => [key, source[key]]),
    ),
  };
}

const landingResources = path.join(
  ROOT,
  "server",
  "landing",
  "src",
  "i18nResources.json",
);
fs.writeFileSync(landingResources, `${JSON.stringify(resources, null, 2)}\n`);
console.log(`[i18n] synced ${landingResources}`);
