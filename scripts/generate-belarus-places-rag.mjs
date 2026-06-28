import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { createRequire } from "node:module";

const repoRoot = path.resolve(import.meta.dirname, "..");
const sourceFiles = [
  "top_belarus_attractions_batch_01_images_fixed.ts",
  "top_belarus_attractions_batch_02.ts",
];
const outFile = path.join(
  repoRoot,
  "dev",
  "rag",
  "belarusPlacesRag.generated.json"
);

const require = createRequire(import.meta.url);
const ts = require(path.join(repoRoot, "client", "node_modules", "typescript"));

function loadTsExports(filePath) {
  const source = fs.readFileSync(filePath, "utf8");
  const js = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      esModuleInterop: true,
    },
    fileName: filePath,
    reportDiagnostics: true,
  });

  const diagnostics = js.diagnostics?.filter((d) => d.category === ts.DiagnosticCategory.Error) ?? [];
  if (diagnostics.length) {
    const messages = diagnostics.map((d) => ts.flattenDiagnosticMessageText(d.messageText, "\n"));
    throw new Error(`TypeScript transpile failed for ${path.basename(filePath)}:\n${messages.join("\n")}`);
  }

  const exports = {};
  const sandbox = {
    exports,
    module: { exports },
    require,
    console,
  };
  vm.runInNewContext(js.outputText, sandbox, { filename: filePath });
  return sandbox.module.exports;
}

function stableStringify(value) {
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(",")}]`;
  if (value && typeof value === "object") {
    return `{${Object.keys(value)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${stableStringify(value[key])}`)
      .join(",")}}`;
  }
  return JSON.stringify(value);
}

function text(value) {
  if (value === null || value === undefined) return "";
  return String(value).trim();
}

function normalizeCoordinates(raw, warnings, id) {
  if (!Array.isArray(raw) || raw.length !== 2) {
    throw new Error(`Impossible coordinates format for ${id}`);
  }

  const lat = Number(raw[0]);
  const lng = Number(raw[1]);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
    throw new Error(`Impossible coordinates format for ${id}`);
  }

  const latOk = lat >= 51 && lat <= 57;
  const lngOk = lng >= 23 && lng <= 33;
  const swappedLooksLikely = lng >= 51 && lng <= 57 && lat >= 23 && lat <= 33;

  if (!latOk || !lngOk) {
    warnings.push(`${id}: coordinates outside Belarus sanity bounds (${lat}, ${lng})`);
  }
  if (swappedLooksLikely) {
    warnings.push(`${id}: coordinates may be swapped (${lat}, ${lng})`);
  }

  return { lat, lng };
}

function withoutEmpty(values) {
  return values.filter((value) => value !== null && value !== undefined && String(value).trim() !== "");
}

function buildRagText(place, coordinates) {
  const parts = [
    [place.name, place.nameEn].filter(Boolean).join(" / "),
    place.category ? `Category: ${place.category}.` : "",
    withoutEmpty([
      place.city ? `City: ${place.city}` : "",
      place.region ? `region: ${place.region}` : "",
      place.country ? `country: ${place.country}` : "",
    ]).join(", ") + ".",
    place.description ? `Description: ${place.description}` : "",
    place.descriptionEn ? `English description: ${place.descriptionEn}` : "",
    place.estimatedTime ? `Estimated time: ${place.estimatedTime}.` : "",
    place.bestSeason ? `Best season: ${place.bestSeason}.` : "",
    place.entryFee !== null && place.entryFee !== undefined && place.entryFee !== ""
      ? `Entry fee: ${place.entryFee}.`
      : "",
    place.imageSource ? `Image source: ${place.imageSource}.` : "",
    `Coordinates: ${coordinates.lat}, ${coordinates.lng}.`,
    `Verified: ${place.verified === true}.`,
  ];
  return withoutEmpty(parts).join(" ").replace(/\s+/g, " ").trim();
}

function normalizePlace(place, sourceFile, warnings) {
  if (!place || typeof place !== "object") throw new Error("Invalid place object");
  const id = text(place.id);
  if (!id) throw new Error("Missing id");

  const title = text(place.name);
  if (!title) throw new Error(`Missing name for ${id}`);

  const coordinates = normalizeCoordinates(place.coordinates, warnings, id);
  const titleEn = text(place.nameEn);
  const category = text(place.category);
  const city = text(place.city);
  const region = text(place.region);
  const country = text(place.country);
  const description = text(place.description);
  const descriptionEn = text(place.descriptionEn);
  const image = text(place.image);
  const sourceImageUrl = text(place.sourceImageUrl);
  const verified = place.verified === true;

  if (!description) warnings.push(`${id}: missing description`);
  if (!category) warnings.push(`${id}: missing category`);
  if (!city && !region) warnings.push(`${id}: missing city and region`);
  if (!image) warnings.push(`${id}: missing image`);
  if (!sourceImageUrl) warnings.push(`${id}: missing sourceImageUrl`);
  if (!verified) warnings.push(`${id}: verified !== true`);

  const tags = [
    category,
    city,
    region,
    country,
    title,
    titleEn,
    text(place.bestSeason),
    text(place.imageSource),
  ].filter(Boolean);

  return {
    id,
    sourceIndex: place.sourceIndex ?? null,
    sourceFile,
    title,
    titleEn,
    city,
    region,
    country,
    category,
    coordinates,
    shortText: withoutEmpty([titleEn ? `${title} / ${titleEn}` : title, city, region, category]).join(" · "),
    ragText: buildRagText(place, coordinates),
    tags: [...new Set(tags)],
    rating: place.rating ?? null,
    estimatedTime: place.estimatedTime ?? null,
    entryFee: place.entryFee ?? null,
    bestSeason: place.bestSeason ?? null,
    image,
    sourceImageUrl,
    imageTitle: place.imageTitle ?? null,
    imageSource: place.imageSource ?? null,
    imageSearchQuery: place.imageSearchQuery ?? null,
    verified,
  };
}

function extractPlaces(exports, sourceFile) {
  const arrays = Object.entries(exports).filter(([, value]) => Array.isArray(value));
  if (!arrays.length) {
    throw new Error(`No exported arrays found in ${sourceFile}`);
  }
  return arrays.flatMap(([, value]) => value);
}

const warnings = [];
const byId = new Map();
const sourceStats = [];
const duplicateSame = [];
const duplicateDifferent = [];

for (const sourceFile of sourceFiles) {
  const absolute = path.join(repoRoot, sourceFile);
  const exported = loadTsExports(absolute);
  const rawPlaces = extractPlaces(exported, sourceFile);
  sourceStats.push({ file: sourceFile, parsed: rawPlaces.length });

  for (const rawPlace of rawPlaces) {
    const item = normalizePlace(rawPlace, sourceFile, warnings);
    const previous = byId.get(item.id);
    if (previous) {
      const prevHash = crypto.createHash("sha256").update(stableStringify(previous.raw)).digest("hex");
      const nextHash = crypto.createHash("sha256").update(stableStringify(rawPlace)).digest("hex");
      if (prevHash !== nextHash) duplicateDifferent.push(item.id);
      else duplicateSame.push(item.id);
      continue;
    }
    byId.set(item.id, { item, raw: rawPlace });
  }
}

if (duplicateDifferent.length) {
  throw new Error(`Duplicate ids with different content: ${duplicateDifferent.join(", ")}`);
}

const items = [...byId.values()].map((entry) => entry.item);
items.sort((a, b) => {
  const ai = a.sourceIndex ?? Number.MAX_SAFE_INTEGER;
  const bi = b.sourceIndex ?? Number.MAX_SAFE_INTEGER;
  return ai - bi || a.id.localeCompare(b.id);
});

const result = {
  version: 1,
  generatedAt: new Date().toISOString(),
  sourceFiles,
  sourceStats,
  environment: "development-only",
  itemCount: items.length,
  validation: {
    warnings,
    duplicateIdsSameContent: duplicateSame,
    duplicateIdsDifferentContent: duplicateDifferent,
  },
  items,
};

fs.mkdirSync(path.dirname(outFile), { recursive: true });
fs.writeFileSync(outFile, `${JSON.stringify(result, null, 2)}\n`, "utf8");

console.log("Belarus places RAG generated");
console.log(`Output: ${path.relative(repoRoot, outFile)}`);
console.log(`Sources: ${sourceStats.map((s) => `${s.file}=${s.parsed}`).join(", ")}`);
console.log(`Items: ${items.length}`);
console.log(`Warnings: ${warnings.length}`);
if (warnings.length) {
  for (const warning of warnings.slice(0, 25)) console.warn(`WARN ${warning}`);
  if (warnings.length > 25) console.warn(`WARN ... ${warnings.length - 25} more`);
}
