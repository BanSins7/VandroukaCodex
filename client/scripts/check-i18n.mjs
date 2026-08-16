import fs from "node:fs";
import path from "node:path";

const LOCALES_DIR = path.join(process.cwd(), "src", "i18n", "locales");
const LANGUAGES = ["ru", "en", "be", "zh"];
const BASE_LANGUAGE = "en";

function flatten(value, prefix = "") {
  return Object.entries(value).flatMap(([key, child]) => {
    const nextKey = prefix ? `${prefix}.${key}` : key;
    if (child && typeof child === "object" && !Array.isArray(child)) {
      return flatten(child, nextKey);
    }
    return [[nextKey, child]];
  });
}

function findDuplicateKeys(text) {
  const scopes = [{ keys: new Set(), name: "" }];
  const duplicates = [];
  let i = 0;

  const skipWhitespace = () => {
    while (i < text.length && /\s/.test(text[i])) i += 1;
  };

  const readString = () => {
    let output = "";
    i += 1;
    while (i < text.length) {
      const char = text[i];
      i += 1;
      if (char === "\\") {
        output += text[i] ?? "";
        i += 1;
        continue;
      }
      if (char === "\"") return output;
      output += char;
    }
    return output;
  };

  const readValue = (key) => {
    skipWhitespace();
    if (text[i] === "{") {
      readObject(key);
      return;
    }
    if (text[i] === "\"") {
      readString();
      return;
    }
    if (text[i] === "[") {
      let depth = 0;
      do {
        if (text[i] === "[") depth += 1;
        if (text[i] === "]") depth -= 1;
        i += 1;
      } while (i < text.length && depth > 0);
      return;
    }
    while (i < text.length && !",}]".includes(text[i])) i += 1;
  };

  const readObject = (name) => {
    i += 1;
    scopes.push({ keys: new Set(), name });
    skipWhitespace();
    while (i < text.length && text[i] !== "}") {
      skipWhitespace();
      const key = readString();
      skipWhitespace();
      if (text[i] === ":") i += 1;

      const scope = scopes[scopes.length - 1];
      const prefix = scopes
        .slice(1)
        .map((item) => item.name)
        .filter(Boolean)
        .join(".");
      const fullKey = prefix ? `${prefix}.${key}` : key;

      if (scope.keys.has(key)) duplicates.push(fullKey);
      scope.keys.add(key);
      readValue(key);
      skipWhitespace();
      if (text[i] === ",") i += 1;
      skipWhitespace();
    }
    i += 1;
    scopes.pop();
  };

  skipWhitespace();
  readObject("");
  return duplicates;
}

let failed = false;
const parsed = new Map();

for (const language of LANGUAGES) {
  const file = path.join(LOCALES_DIR, language, "translation.json");
  const text = fs.readFileSync(file, "utf8");
  const duplicates = findDuplicateKeys(text);
  if (duplicates.length > 0) {
    failed = true;
    console.error(`[i18n] ${language}: duplicate keys:\n${duplicates.join("\n")}`);
  }
  const staleFiles = fs
    .readdirSync(path.join(LOCALES_DIR, language))
    .filter((name) => /^generated-\d+\.json$/.test(name));
  if (staleFiles.length > 0) {
    failed = true;
    console.error(`[i18n] ${language}: remove generated overlays: ${staleFiles.join(", ")}`);
  }
  parsed.set(language, JSON.parse(text));
}

const baseKeys = flatten(parsed.get(BASE_LANGUAGE)).map(([key]) => key);
const baseKeySet = new Set(baseKeys);

for (const language of LANGUAGES) {
  const keys = flatten(parsed.get(language)).map(([key]) => key);
  const keySet = new Set(keys);
  const missing = baseKeys.filter((key) => !keySet.has(key));
  const extra = keys.filter((key) => !baseKeySet.has(key));

  if (missing.length > 0 || extra.length > 0) {
    failed = true;
    console.error(`[i18n] ${language}: missing=${missing.length}, extra=${extra.length}`);
    if (missing.length > 0) console.error(`Missing:\n${missing.join("\n")}`);
    if (extra.length > 0) console.error(`Extra:\n${extra.join("\n")}`);
  }

  for (const [key, value] of flatten(parsed.get(language))) {
    if (typeof value === "string" && (!value.trim() || /\?{2,}/.test(value))) {
      failed = true;
      console.error(`[i18n] ${language}.${key}: empty or corrupted value`);
    }
  }
}

function placeholders(value) {
  if (typeof value !== "string") return [];
  return [...value.matchAll(/\{\{?\s*([\w.]+)\s*\}?\}/g)]
    .map((match) => match[1])
    .sort();
}

const baseFlat = new Map(flatten(parsed.get(BASE_LANGUAGE)));
for (const language of LANGUAGES) {
  const localized = new Map(flatten(parsed.get(language)));
  for (const [key, baseValue] of baseFlat) {
    const expected = placeholders(baseValue);
    const actual = placeholders(localized.get(key));
    if (JSON.stringify(expected) !== JSON.stringify(actual)) {
      failed = true;
      console.error(`[i18n] ${language}.${key}: placeholders ${actual.join(",")} != ${expected.join(",")}`);
    }
  }
}

for (const language of ["ru", "be", "zh"]) {
  const base = flatten(parsed.get(BASE_LANGUAGE));
  const localized = new Map(flatten(parsed.get(language)));
  const suspicious = base
    .filter(([key, value]) => typeof value === "string" && /[A-Za-z]/.test(value))
    .filter(([key, value]) => localized.get(key) === value)
    .filter(([, value]) => !/^(Vandrouka|BELTRIP|Alesya|@Alesya|AI|PDF|FAQ|BYN|USD|EUR|RUB|CNY|ERIP|Google|Google Maps|Apple Maps|Yandex|OpenStreetMap|OSM|CARTO|ESC|VT|NF|Email)$/.test(value))
    .filter(([, value]) => !/^[\w.+-]+@[\w.-]+$/.test(value))
    .filter(([, value]) => /[A-Za-z]/.test(value.replace(/\{\{[^}]+\}\}/g, "")));
  if (suspicious.length > 0) {
    failed = true;
    console.error(`[i18n] ${language}: ${suspicious.length} values still copy English:`);
    console.error(suspicious.map(([key]) => key).join("\n"));
  }
}

const belarusianRussianLetters = flatten(parsed.get("be"))
  .filter(([, value]) => typeof value === "string" && /[иъщ]/i.test(value));
if (belarusianRussianLetters.length > 0) {
  failed = true;
  console.error("[i18n] be: Russian-only letters found outside the explicit brand/code allowlist:");
  console.error(belarusianRussianLetters.map(([key]) => key).join("\n"));
}

const traditionalChineseCharacters = /[體國門這個與為於學時會來說後發裡遊區點開關書處樂義萬東風龍線網頁標題覽聯繫應該還讓見過將從對實現選擇設語寫報導務費預訂隱條資訊衛據續專業聲愛圖備編輯刪總薦歡碼誤敗]/;
const traditionalChineseValues = flatten(parsed.get("zh"))
  .filter(([, value]) => typeof value === "string" && traditionalChineseCharacters.test(value));
if (traditionalChineseValues.length > 0) {
  failed = true;
  console.error("[i18n] zh: Traditional Chinese characters found:");
  console.error(traditionalChineseValues.map(([key]) => key).join("\n"));
}

const projectRoot = path.resolve(process.cwd(), "..");
const publicContentPath = path.join(process.cwd(), "src", "i18n", "publicContent.json");
const publicContent = JSON.parse(fs.readFileSync(publicContentPath, "utf8"));
const expectedContentCounts = {
  articles: 7,
  events: 96,
  places: 8,
  blog: 8,
  attractions: 420,
};
for (const language of LANGUAGES) {
  const localeContent = publicContent[language];
  if (!localeContent) {
    failed = true;
    console.error(`[i18n] publicContent.${language}: missing locale`);
    continue;
  }
  for (const [section, expectedCount] of Object.entries(expectedContentCounts)) {
    const count = Object.keys(localeContent[section] ?? {}).length;
    if (count !== expectedCount) {
      failed = true;
      console.error(`[i18n] publicContent.${language}.${section}: ${count} != ${expectedCount}`);
    }
  }
  for (const [key, value] of flatten(localeContent)) {
    if (typeof value === "string" && !value.trim()) {
      failed = true;
      console.error(`[i18n] publicContent.${language}.${key}: empty value`);
    }
    if (
      typeof value === "string"
      && /Verified Belarus place|PLACES_400_VERIFIED\.md/i.test(value)
    ) {
      failed = true;
      console.error(`[i18n] publicContent.${language}.${key}: source provenance leaked into UI`);
    }
    if (language === "be" && typeof value === "string" && /[иъщ]/i.test(value)) {
      failed = true;
      console.error(`[i18n] publicContent.be.${key}: Russian-only letter found`);
    }
    if (language === "zh" && typeof value === "string" && traditionalChineseCharacters.test(value)) {
      failed = true;
      console.error(`[i18n] publicContent.zh.${key}: Traditional Chinese character found`);
    }
  }
}

const landingKeys = [
  "header", "hero", "section2", "section3", "events", "journal",
  "footer", "article", "event", "languageSwitcher", "flow", "landingAuth",
];
const landingResourcesPath = path.join(projectRoot, "server", "landing", "src", "i18nResources.json");
const landingResources = JSON.parse(fs.readFileSync(landingResourcesPath, "utf8"));
for (const language of LANGUAGES) {
  const expected = Object.fromEntries(
    landingKeys.map((key) => [key, parsed.get(language)[key]]),
  );
  if (JSON.stringify(landingResources[language]?.translation) !== JSON.stringify(expected)) {
    failed = true;
    console.error(`[i18n] landing resources for ${language} are stale; run node scripts/sync-public-localization.mjs`);
  }
}

for (const name of ["articles.ts", "eventsData.ts", "places.ts"]) {
  const clientFile = path.join(projectRoot, "client", "src", "landing", "data", name);
  const landingFile = path.join(projectRoot, "server", "landing", "src", "data", name);
  if (fs.readFileSync(clientFile, "utf8") !== fs.readFileSync(landingFile, "utf8")) {
    failed = true;
    console.error(`[i18n] duplicated landing data differs: ${name}`);
  }
}

if (failed) process.exit(1);

console.log("[i18n] dictionaries are complete and duplicate-free");
