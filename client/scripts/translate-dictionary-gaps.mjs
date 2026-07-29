import fs from "node:fs";
import path from "node:path";

const ROOT = process.cwd();
const LOCALES_DIR = path.join(ROOT, "src", "i18n", "locales");
const ENV_FILE = path.join(ROOT, ".env.local");
const BATCH_SIZE = 55;

function readEnv(file) {
  if (!fs.existsSync(file)) return {};
  return Object.fromEntries(
    fs
      .readFileSync(file, "utf8")
      .split(/\r?\n/)
      .map((line) => line.match(/^([A-Za-z_][A-Za-z0-9_]*)=(.*)$/))
      .filter(Boolean)
      .map((match) => [
        match[1],
        match[2].trim().replace(/^(['"])(.*)\1$/, "$2"),
      ]),
  );
}

function flatten(value, prefix = "", output = {}) {
  for (const [key, child] of Object.entries(value)) {
    const nextKey = prefix ? `${prefix}.${key}` : key;
    if (child && typeof child === "object" && !Array.isArray(child)) {
      flatten(child, nextKey, output);
    } else {
      output[nextKey] = child;
    }
  }
  return output;
}

function setPath(target, dottedKey, value) {
  const parts = dottedKey.split(".");
  let cursor = target;
  for (const part of parts.slice(0, -1)) cursor = cursor[part];
  cursor[parts.at(-1)] = value;
}

function placeholders(value) {
  return [...String(value).matchAll(/\{\{[^}]+\}\}/g)].map((match) => match[0]).sort();
}

function isTranslatable(value) {
  const clean = String(value)
    .replace(/\{\{[^}]+\}\}/g, "")
    .replace(/https?:\/\/\S+/g, "");
  return /[A-Za-zА-Яа-яЁёЎўІі]{2}/.test(clean);
}

function isProtected(value) {
  const text = String(value).trim();
  return (
    /^(Vandrouka|Alesya|@Alesya|AI|PDF|FAQ|BYN|USD|EUR|RUB|CNY|Google|Yandex|OpenStreetMap|OSM|CARTO|ESC|VT|NF)$/u.test(text) ||
    /^https?:\/\//.test(text) ||
    /^[\w.+-]+@[\w.-]+$/.test(text)
  );
}

const env = { ...readEnv(ENV_FILE), ...process.env };
const apiKey = env.OPENROUTER_API_KEY;
const model =
  env.OPENROUTER_MODEL_CHAT ||
  env.OPENROUTER_MODEL ||
  "google/gemini-2.5-flash-lite";

if (!apiKey) throw new Error("OPENROUTER_API_KEY is not configured");

async function translateBatch(values, language, attempt = 1) {
  const response = await fetch("https://openrouter.ai/api/v1/chat/completions", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
      "HTTP-Referer": "https://beltripplanner.com",
      "X-Title": "Vandrouka offline localization",
    },
    body: JSON.stringify({
      model,
      temperature: 0.1,
      response_format: { type: "json_object" },
      provider: {
        allow_fallbacks: false,
        require_parameters: true,
        data_collection: "deny",
      },
      messages: [
        {
          role: "system",
          content:
            `Translate every JSON value into ${language}. Return one JSON object with exactly the same keys. ` +
            "Use natural travel-product UI language. Preserve {{interpolation}}, markdown, newlines, punctuation, URLs, brand names, currency codes, and keyboard labels exactly. " +
            "Do not add explanations. Chinese must be Simplified Chinese. Belarusian must use the official orthography.",
        },
        { role: "user", content: JSON.stringify(values) },
      ],
    }),
  });

  if (!response.ok) {
    if (attempt < 3) {
      await new Promise((resolve) => setTimeout(resolve, attempt * 1200));
      return translateBatch(values, language, attempt + 1);
    }
    throw new Error(`OpenRouter translation failed: ${response.status}`);
  }

  const payload = await response.json();
  const content = payload.choices?.[0]?.message?.content;
  const parsed = JSON.parse(content);
  for (const [key, source] of Object.entries(values)) {
    if (typeof parsed[key] !== "string") throw new Error(`Missing translated key: ${key}`);
    if (placeholders(parsed[key]).join("|") !== placeholders(source).join("|")) {
      throw new Error(`Interpolation changed for ${key}`);
    }
  }
  return parsed;
}

async function translateLocale(locale, sourceByKey, candidates, language) {
  const file = path.join(LOCALES_DIR, locale, "translation.json");
  const tree = JSON.parse(fs.readFileSync(file, "utf8"));
  for (let index = 0; index < candidates.length; index += BATCH_SIZE) {
    const keys = candidates.slice(index, index + BATCH_SIZE);
    const input = Object.fromEntries(keys.map((key) => [key, sourceByKey[key]]));
    const translated = await translateBatch(input, language);
    for (const [key, value] of Object.entries(translated)) setPath(tree, key, value);
    fs.writeFileSync(file, `${JSON.stringify(tree, null, 2)}\n`);
    console.log(`[i18n] ${locale}: ${Math.min(index + BATCH_SIZE, candidates.length)}/${candidates.length}`);
  }
}

const dictionaries = Object.fromEntries(
  ["ru", "en", "be", "zh"].map((locale) => {
    const file = path.join(LOCALES_DIR, locale, "translation.json");
    return [locale, flatten(JSON.parse(fs.readFileSync(file, "utf8")))];
  }),
);

const ruCandidates = Object.keys(dictionaries.en).filter(
  (key) =>
    (dictionaries.ru[key] === dictionaries.en[key] || /\?{2,}/.test(String(dictionaries.ru[key]))) &&
    typeof dictionaries.en[key] === "string" &&
    isTranslatable(dictionaries.en[key]) &&
    !isProtected(dictionaries.en[key]),
);

const beSource = {};
const beCandidates = Object.keys(dictionaries.en).filter((key) => {
  const target = dictionaries.be[key];
  const source =
    /\?{2,}/.test(String(target))
      ? dictionaries.en[key]
      : target === dictionaries.en[key]
      ? dictionaries.en[key]
      : target === dictionaries.ru[key]
        ? dictionaries.ru[key]
        : null;
  if (typeof source !== "string" || !isTranslatable(source) || isProtected(source)) return false;
  beSource[key] = source;
  return true;
});

const zhCandidates = Object.keys(dictionaries.en).filter(
  (key) =>
    (dictionaries.zh[key] === dictionaries.en[key] || /\?{2,}/.test(String(dictionaries.zh[key]))) &&
    typeof dictionaries.en[key] === "string" &&
    isTranslatable(dictionaries.en[key]) &&
    !isProtected(dictionaries.en[key]),
);

await translateLocale("ru", dictionaries.en, ruCandidates, "Russian");
await translateLocale("be", beSource, beCandidates, "Belarusian");
await translateLocale("zh", dictionaries.en, zhCandidates, "Simplified Chinese");

console.log(
  `[i18n] translated gaps: ru=${ruCandidates.length}, be=${beCandidates.length}, zh=${zhCandidates.length}`,
);
