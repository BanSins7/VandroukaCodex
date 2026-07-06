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

function deepMerge(target, source) {
  for (const [key, value] of Object.entries(source)) {
    if (value && typeof value === "object" && !Array.isArray(value)) {
      target[key] = deepMerge({ ...(target[key] ?? {}) }, value);
    } else {
      target[key] = value;
    }
  }
  return target;
}

for (const language of LANGUAGES) {
  const file = path.join(LOCALES_DIR, language, "translation.json");
  const text = fs.readFileSync(file, "utf8");
  const duplicates = findDuplicateKeys(text);
  if (duplicates.length > 0) {
    failed = true;
    console.error(`[i18n] ${language}: duplicate keys:\n${duplicates.join("\n")}`);
  }
  const base = JSON.parse(text);
  const generatedFiles = fs.readdirSync(path.join(LOCALES_DIR, language)).filter((name) => /^generated-\d+\.json$/.test(name));
  const effective = generatedFiles.reduce(
    (result, name) => deepMerge(result, JSON.parse(fs.readFileSync(path.join(LOCALES_DIR, language, name), "utf8"))),
    base,
  );
  parsed.set(language, effective);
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
}

for (const language of ["be", "zh"]) {
  const base = flatten(parsed.get(BASE_LANGUAGE));
  const localized = new Map(flatten(parsed.get(language)));
  const suspicious = base
    .filter(([key, value]) => typeof value === "string" && /[A-Za-z]/.test(value))
    .filter(([key, value]) => localized.get(key) === value)
    .filter(([, value]) => !/^(Vandrouka|Alesya|@Alesya|AI|PDF|FAQ|BYN|USD|EUR|RUB|CNY|Google|Yandex|OpenStreetMap|OSM|CARTO|ESC|VT|NF)$/.test(value))
    .filter(([, value]) => !/^[\w.+-]+@[\w.-]+$/.test(value))
    .filter(([, value]) => /[A-Za-z]/.test(value.replace(/\{\{[^}]+\}\}/g, "")));
  if (suspicious.length > 0) {
    failed = true;
    console.error(`[i18n] ${language}: ${suspicious.length} values still copy English:`);
    console.error(suspicious.map(([key]) => key).join("\n"));
  }
}

if (failed) process.exit(1);

console.log("[i18n] dictionaries are complete and duplicate-free");
