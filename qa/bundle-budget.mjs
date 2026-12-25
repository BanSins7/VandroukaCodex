/**
 * Keeps the first load of the main pages small. Run after `next build`.
 * Counts the gzipped JavaScript that a browser requests before the page can answer a click.
 * Raise a limit only together with a reason in the same commit.
 */
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const build = path.join(root, "client", ".next");
const manifestFile = path.join(build, "app-build-manifest.json");
if (!fs.existsSync(manifestFile)) {
  console.error("No client build found. Run `npm --prefix client run build` first.");
  process.exit(1);
}

const LIMITS_KB = [
  { pattern: /./, limit: 450 },
  { pattern: /^\/\(app\)\/onboarding\//, limit: 380 },
  { pattern: /^\/\(app\)\/dashboard\/(trips|friends|news|profile)\//, limit: 350 },
];

const { pages } = JSON.parse(fs.readFileSync(manifestFile, "utf8"));
const sizes = new Map();
const gzipSize = (file) => {
  if (!sizes.has(file)) sizes.set(file, zlib.gzipSync(fs.readFileSync(path.join(build, file))).length);
  return sizes.get(file);
};

const rows = [];
for (const [page, ownFiles] of Object.entries(pages)) {
  // The admin panel is a separate product screen with its own framework bundle.
  if (!page.endsWith("/page") || page.includes("(payload)") || page.startsWith("/dev/")) continue;
  const files = new Set(ownFiles);
  const segments = page.split("/");
  for (let depth = 1; depth < segments.length; depth += 1) {
    for (const file of pages[`${segments.slice(0, depth).join("/")}/layout`] ?? []) files.add(file);
  }
  const size = [...files].filter((file) => file.endsWith(".js")).reduce((total, file) => total + gzipSize(file), 0) / 1024;
  const limit = LIMITS_KB.filter(({ pattern }) => pattern.test(page)).at(-1).limit;
  rows.push({ page, size, limit });
}

rows.sort((left, right) => right.size - left.size);
for (const { page, size, limit } of rows) {
  console.log(`${size > limit ? "OVER" : "ok  "} ${size.toFixed(0).padStart(5)} KB of ${limit} ${page}`);
}
const over = rows.filter(({ size, limit }) => size > limit);
if (over.length) {
  console.error(`${over.length} page(s) load more than allowed. Load heavy parts on demand with next/dynamic or import().`);
  process.exit(1);
}
console.log(`First load is within the budget on ${rows.length} pages`);
