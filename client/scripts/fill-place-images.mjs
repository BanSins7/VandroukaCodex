import fs from "node:fs";
import path from "node:path";
import { TOP_BELARUS_ATTRACTIONS } from "../src/constants/attractions.ts";

const OUT = path.join(import.meta.dirname, "place-image-overrides.json");
const REPORT = path.join(import.meta.dirname, "place-image-report.json");
const COMMONS_API = "https://commons.wikimedia.org/w/api.php";
const WIKIDATA_API = "https://www.wikidata.org/w/api.php";

async function fetchJson(url, timeoutMs = 8000) {
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), timeoutMs);
    const res = await fetch(url, {
      signal: controller.signal,
      headers: {
        "User-Agent": "Vandrouka/1.0 (place image enrichment; contact: local-dev)",
      },
    });
    clearTimeout(timeout);
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function parseSearchTerm(sourceImageUrl) {
  try {
    const url = new URL(sourceImageUrl);
    return url.searchParams.get("search") || "";
  } catch {
    return "";
  }
}

function tokens(value) {
  return String(value)
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .split(/\s+/)
    .filter((x) => x.length > 2);
}

function scoreCandidate(place, title, query) {
  const titleTokens = new Set(tokens(title));
  const wanted = [
    ...tokens(place.nameEn),
    ...tokens(place.name),
    ...tokens(place.city),
    ...tokens(query),
  ];
  let score = 0;
  for (const token of wanted) {
    if (titleTokens.has(token)) score += 2;
    else if ([...titleTokens].some((t) => t.includes(token) || token.includes(t))) score += 1;
  }
  if (/map|coat|flag|logo|svg|diagram|locator|seal|stamp|icon/i.test(title)) score -= 8;
  if (/\.(jpg|jpeg|png|webp)$/i.test(title)) score += 2;
  return score;
}

async function commonsSearch(place, query) {
  const params = new URLSearchParams({
    action: "query",
    generator: "search",
    gsrnamespace: "6",
    gsrlimit: "5",
    gsrsearch: query,
    prop: "imageinfo",
    iiprop: "url|size|mime",
    format: "json",
    origin: "*",
  });
  const data = await fetchJson(`${COMMONS_API}?${params}`);
  if (!data) return null;
  const pages = Object.values(data.query?.pages ?? {});
  const candidates = pages
    .map((page) => {
      const info = page.imageinfo?.[0];
      if (!info?.url || !String(info.mime ?? "").startsWith("image/")) return null;
      return {
        title: page.title,
        image: info.url,
        width: info.width,
        height: info.height,
        score: scoreCandidate(place, page.title, query),
      };
    })
    .filter(Boolean)
    .filter((x) => x.width >= 300 && x.height >= 200)
    .sort((a, b) => b.score - a.score);
  return candidates[0] && candidates[0].score > 0 ? candidates[0] : null;
}

async function commonsFileUrl(filename) {
  const params = new URLSearchParams({
    action: "query",
    titles: `File:${filename}`,
    prop: "imageinfo",
    iiprop: "url|size|mime",
    format: "json",
    origin: "*",
  });
  const data = await fetchJson(`${COMMONS_API}?${params}`);
  const page = Object.values(data?.query?.pages ?? {})[0];
  const info = page?.imageinfo?.[0];
  if (!info?.url || !String(info.mime ?? "").startsWith("image/")) return null;
  if (info.width < 300 || info.height < 200) return null;
  return {
    title: `File:${filename}`,
    image: info.url,
    width: info.width,
    height: info.height,
    score: 5,
  };
}

async function wikidataImage(place, query, language) {
  const searchParams = new URLSearchParams({
    action: "wbsearchentities",
    search: query,
    language,
    uselang: language,
    limit: "5",
    format: "json",
    origin: "*",
  });
  const searchData = await fetchJson(`${WIKIDATA_API}?${searchParams}`);
  const entities = searchData?.search ?? [];

  for (const entity of entities) {
    const label = entity.label ?? "";
    const description = entity.description ?? "";
    const score = scoreCandidate(place, `${label} ${description}`, query);
    if (score <= 0) continue;

    const entityData = await fetchJson(`https://www.wikidata.org/wiki/Special:EntityData/${entity.id}.json`);
    const claim = entityData?.entities?.[entity.id]?.claims?.P18?.[0];
    const filename = claim?.mainsnak?.datavalue?.value;
    if (!filename) continue;

    const file = await commonsFileUrl(filename);
    if (file) {
      return {
        ...file,
        title: file.title,
        score,
        wikidataId: entity.id,
        wikidataLabel: label,
      };
    }
  }

  return null;
}

const existing = fs.existsSync(OUT) ? JSON.parse(fs.readFileSync(OUT, "utf8")) : {};
const overrides = { ...existing };
const report = [];

const missing = TOP_BELARUS_ATTRACTIONS.filter((place) => !place.image && !overrides[place.id]);

for (let i = 0; i < missing.length; i += 1) {
  const place = missing[i];
  const sourceQuery = parseSearchTerm(place.sourceImageUrl);
  const queries = [
    sourceQuery,
    `${place.nameEn} ${place.city} Belarus`,
    `${place.nameEn} Belarus`,
    `${place.name} ${place.city}`,
  ].filter(Boolean);

  let found = null;
  let foundQuery = "";
  let foundSource = "";
  for (const query of queries) {
    found = await wikidataImage(place, query, /[а-яёіў]/i.test(query) ? "ru" : "en");
    await sleep(100);
    if (found) {
      foundQuery = query;
      foundSource = `Wikidata ${found.wikidataId}`;
      break;
    }

    found = await commonsSearch(place, query);
    await sleep(100);
    if (found) {
      foundQuery = query;
      foundSource = "Wikimedia Commons";
      break;
    }
    found = null;
  }

  if (found) {
    overrides[place.id] = {
      image: found.image,
      imageTitle: found.title,
      imageSource: foundSource,
      imageSearchQuery: foundQuery,
    };
  }

  report.push({
    id: place.id,
    name: place.name,
    nameEn: place.nameEn,
    city: place.city,
    sourceImageUrl: place.sourceImageUrl,
    found: Boolean(found),
    image: found?.image ?? "",
    title: found?.title ?? "",
    source: foundSource,
    query: foundQuery,
    score: found?.score ?? 0,
  });

  console.log(`${i + 1}/${missing.length} ${place.id}: ${found ? "OK" : "MISS"}`);
  fs.writeFileSync(OUT, JSON.stringify(overrides, null, 2), "utf8");
  fs.writeFileSync(REPORT, JSON.stringify(report, null, 2), "utf8");
}

fs.writeFileSync(OUT, JSON.stringify(overrides, null, 2), "utf8");
fs.writeFileSync(REPORT, JSON.stringify(report, null, 2), "utf8");

console.log(`Saved overrides: ${Object.keys(overrides).length}`);
console.log(`New found: ${report.filter((x) => x.found).length}`);
