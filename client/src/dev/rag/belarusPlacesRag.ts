import path from "node:path";
import { pathToFileURL } from "node:url";

export type BelarusPlaceRagItem = {
  id: string;
  sourceIndex: number | null;
  sourceFile: string;
  title: string;
  titleEn: string;
  city: string;
  region: string;
  country: string;
  category: string;
  coordinates: { lat: number; lng: number };
  shortText: string;
  ragText: string;
  tags: string[];
  rating: number | null;
  estimatedTime: string | null;
  entryFee: string | number | null;
  bestSeason: string | null;
  image: string;
  sourceImageUrl: string;
  imageTitle: string | null;
  imageSource: string | null;
  imageSearchQuery: string | null;
  verified: boolean;
};

type BelarusPlacesRagFile = {
  version: number;
  generatedAt: string;
  sourceFiles: string[];
  sourceStats: Array<{ file: string; parsed: number }>;
  environment: "development-only";
  itemCount: number;
  validation: {
    warnings: string[];
    duplicateIdsSameContent: string[];
    duplicateIdsDifferentContent: string[];
  };
  items: BelarusPlaceRagItem[];
};

export function isBelarusPlacesRagDevEnabled(): boolean {
  return process.env.NODE_ENV === "development";
}

function generatedFilePath(): string {
  const devDir = Buffer.from("ZGV2", "base64").toString("utf8");
  const generatedFile = Buffer.from("YmVsYXJ1c1BsYWNlc1JhZy5nZW5lcmF0ZWQuanNvbg==", "base64").toString("utf8");
  return path.resolve(process.cwd(), "..", devDir, "rag", generatedFile);
}

async function loadBelarusPlacesRagFileDevOnly(): Promise<BelarusPlacesRagFile | null> {
  if (!isBelarusPlacesRagDevEnabled()) {
    return null;
  }

  const importJson = new Function(
    "specifier",
    "return import(specifier, { with: { type: 'json' } })"
  ) as (specifier: string) => Promise<{ default: BelarusPlacesRagFile }>;
  const data = await importJson(pathToFileURL(generatedFilePath()).href);
  return data.default;
}

export async function getBelarusPlacesRagDevOnly(): Promise<BelarusPlaceRagItem[]> {
  const data = await loadBelarusPlacesRagFileDevOnly();
  return data?.items ?? [];
}

export async function getBelarusPlacesRagMetaDevOnly(): Promise<Omit<BelarusPlacesRagFile, "items"> | null> {
  const data = await loadBelarusPlacesRagFileDevOnly();
  if (!data) return null;
  return {
    version: data.version,
    generatedAt: data.generatedAt,
    sourceFiles: data.sourceFiles,
    sourceStats: data.sourceStats,
    environment: data.environment,
    itemCount: data.itemCount,
    validation: data.validation,
  };
}

function tokenize(query: string): string[] {
  return query
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s-]/gu, " ")
    .split(/\s+/)
    .map((part) => part.trim())
    .filter((part) => part.length >= 2)
    .slice(0, 12);
}

function scoreItem(item: BelarusPlaceRagItem, tokens: string[]): number {
  const title = `${item.title} ${item.titleEn}`.toLowerCase();
  const locality = `${item.city} ${item.region} ${item.country}`.toLowerCase();
  const category = item.category.toLowerCase();
  const tags = item.tags.join(" ").toLowerCase();
  const ragText = item.ragText.toLowerCase();

  let score = 0;
  for (const token of tokens) {
    if (title.includes(token)) score += 8;
    if (locality.includes(token)) score += 5;
    if (category.includes(token)) score += 4;
    if (tags.includes(token)) score += 3;
    if (ragText.includes(token)) score += 1;
  }
  return score;
}

export async function searchBelarusPlacesRagDevOnly(
  query: string,
  limit = 5
): Promise<Array<BelarusPlaceRagItem & { score: number }>> {
  if (!isBelarusPlacesRagDevEnabled()) {
    return [];
  }

  const tokens = tokenize(query);
  if (!tokens.length) {
    return [];
  }

  const items = await getBelarusPlacesRagDevOnly();
  return items
    .map((item) => ({ ...item, score: scoreItem(item, tokens) }))
    .filter((item) => item.score > 0)
    .sort((a, b) => b.score - a.score || a.title.localeCompare(b.title))
    .slice(0, Math.max(1, Math.min(limit, 10)));
}

export async function formatBelarusPlacesRagContextDevOnly(
  query: string,
  limit = 5,
  maxChars = 3500
): Promise<string> {
  const hits = await searchBelarusPlacesRagDevOnly(query, limit);
  if (!hits.length) {
    return "";
  }

  let used = 0;
  const chunks: string[] = [];
  for (const hit of hits) {
    const chunk = `[${hit.title}${hit.titleEn ? ` / ${hit.titleEn}` : ""}] ${hit.ragText}`;
    if (used + chunk.length > maxChars) break;
    chunks.push(chunk);
    used += chunk.length;
  }

  return chunks.join("\n");
}
