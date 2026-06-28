import fs from "node:fs";
import path from "node:path";

const LOCALES_DIR = path.join(process.cwd(), "src", "i18n", "locales");
const PATCHES_DIR = path.join(process.cwd(), "src", "i18n", "patches");

function deepMerge(target, source) {
  for (const [key, value] of Object.entries(source)) {
    if (value && typeof value === "object" && !Array.isArray(value)) {
      if (!target[key] || typeof target[key] !== "object") target[key] = {};
      deepMerge(target[key], value);
    } else {
      target[key] = value;
    }
  }
  return target;
}

function flatten(value, prefix = "") {
  return Object.entries(value).flatMap(([key, child]) => {
    const nextKey = prefix ? `${prefix}.${key}` : key;
    if (child && typeof child === "object" && !Array.isArray(child)) {
      return flatten(child, nextKey);
    }
    return [[nextKey, child]];
  });
}

for (const [locale, patchFile] of [
  ["zh", "zh-missing.json"],
  ["be", "be-missing.json"],
]) {
  const patchPath = path.join(PATCHES_DIR, patchFile);
  if (!fs.existsSync(patchPath)) {
    console.error(`[i18n] patch not found: ${patchPath}`);
    process.exit(1);
  }
  const patch = JSON.parse(fs.readFileSync(patchPath, "utf8"));
  const targetPath = path.join(LOCALES_DIR, locale, "translation.json");
  const target = JSON.parse(fs.readFileSync(targetPath, "utf8"));
  deepMerge(target, patch);
  fs.writeFileSync(targetPath, `${JSON.stringify(target, null, 2)}\n`, "utf8");
  console.log(`[i18n] merged ${flatten(patch).length} keys into ${locale}`);
}
