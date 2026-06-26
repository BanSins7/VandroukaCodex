/**
 * Comprehensive search for correct Wikimedia Commons images for each attraction.
 * Uses the Commons search API with multiple query strategies per object.
 *
 * Run: npx tsx scripts/search-all-commons-images.mjs
 */
import { TOP_BELARUS_ATTRACTIONS } from "../src/constants/attractions.ts";
import fs from "fs";

const UA = "VandroukaBot/1.0 (vandrouka.by image research; contact@vandrouka.by)";

function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }

async function searchCommons(query, limit = 6) {
  const params = new URLSearchParams({
    action: "query",
    format: "json",
    origin: "*",
    list: "search",
    srsearch: query,
    srnamespace: "6",
    srlimit: String(limit),
    srprop: "snippet|size",
  });
  const url = `https://commons.wikimedia.org/w/api.php?${params}`;
  try {
    const res = await fetch(url, { headers: { "User-Agent": UA } });
    if (!res.ok) return [];
    const data = await res.json();
    return (data.query?.search ?? []).map(r => r.title.replace(/^File:/, ""));
  } catch { return []; }
}

async function getImageInfo(filename) {
  const params = new URLSearchParams({
    action: "query",
    format: "json",
    origin: "*",
    titles: `File:${filename}`,
    prop: "imageinfo",
    iiprop: "url|size|mime|extmetadata",
    iiurlwidth: "800",
  });
  const url = `https://commons.wikimedia.org/w/api.php?${params}`;
  try {
    const res = await fetch(url, { headers: { "User-Agent": UA } });
    if (!res.ok) return null;
    const data = await res.json();
    const pages = data.query?.pages ?? {};
    const page = pages[Object.keys(pages)[0]];
    if (page?.missing !== undefined) return null;
    const ii = page.imageinfo?.[0];
    if (!ii) return null;
    // Skip non-image files (PDFs, SVGs that are logos, etc.)
    if (!ii.mime?.startsWith("image/")) return null;
    if (ii.mime === "image/svg+xml") return null; // skip SVGs (usually logos/icons)
    const meta = ii.extmetadata ?? {};
    return {
      title: page.title,
      url: ii.url,
      thumbUrl: ii.thumburl,
      width: ii.width,
      height: ii.height,
      mime: ii.mime,
      desc: meta.ImageDescription?.value?.replace(/<[^>]*>/g, "").slice(0, 200) ?? "",
      license: meta.LicenseShortName?.value?.replace(/<[^>]*>/g, "") ?? "",
      author: meta.Artist?.value?.replace(/<[^>]*>/g, "").trim().slice(0, 100) ?? "",
    };
  } catch { return null; }
}

function scoreResult(info, attraction) {
  if (!info) return -1;
  let score = 0;
  const title = info.title.toLowerCase();
  const desc = (info.desc ?? "").toLowerCase();
  const nameRu = attraction.name.toLowerCase();
  const nameEn = attraction.nameEn.toLowerCase();
  const city = attraction.city.toLowerCase();

  // Title matches
  for (const word of nameEn.split(/[\s,()-]+/).filter(w => w.length > 2)) {
    if (title.includes(word.toLowerCase())) score += 3;
    if (desc.includes(word.toLowerCase())) score += 1;
  }
  for (const word of nameRu.split(/[\s,()-]+/).filter(w => w.length > 2)) {
    if (title.includes(word.toLowerCase())) score += 3;
    if (desc.includes(word.toLowerCase())) score += 1;
  }
  if (city && title.includes(city)) score += 2;
  if (city && desc.includes(city)) score += 1;

  // Prefer larger images
  if (info.width >= 1000) score += 2;
  else if (info.width >= 600) score += 1;

  // Penalize very small images
  if (info.width < 300) score -= 3;

  // Prefer JPEG
  if (info.mime === "image/jpeg") score += 1;

  return score;
}

const results = [];
const failed = [];

for (let i = 0; i < TOP_BELARUS_ATTRACTIONS.length; i++) {
  const a = TOP_BELARUS_ATTRACTIONS[i];
  process.stdout.write(`[${i + 1}/${TOP_BELARUS_ATTRACTIONS.length}] ${a.name} (${a.city})... `);

  // Build multiple search queries
  const queries = [
    `${a.nameEn} ${a.city} Belarus`,
    `${a.name} ${a.city}`,
    `${a.nameEn} Belarus`,
    `${a.name} Belarus`,
  ];

  // Add city-specific queries for common types
  if (a.category === "castle") queries.push(`${a.city} castle Belarus`);
  if (a.category === "church") queries.push(`${a.city} church Belarus костёл`);

  let bestInfo = null;
  let bestScore = -1;
  const triedFiles = new Set();

  for (const q of queries) {
    const files = await searchCommons(q, 8);
    await sleep(150);
    for (const f of files) {
      if (triedFiles.has(f)) continue;
      triedFiles.add(f);
      const info = await getImageInfo(f);
      await sleep(100);
      const sc = scoreResult(info, a);
      if (sc > bestScore) {
        bestScore = sc;
        bestInfo = info;
      }
    }
    if (bestScore >= 8) break; // Good enough, stop searching
  }

  if (bestInfo && bestScore >= 3) {
    results.push({
      id: a.id,
      name: a.name,
      city: a.city,
      region: a.region,
      category: a.category,
      oldImage: a.image,
      newTitle: bestInfo.title,
      newUrl: bestInfo.url,
      newThumbUrl: bestInfo.thumbUrl,
      width: bestInfo.width,
      height: bestInfo.height,
      score: bestScore,
      desc: bestInfo.desc,
      license: bestInfo.license,
      author: bestInfo.author,
    });
    console.log(`FOUND (score=${bestScore}): ${bestInfo.title}`);
  } else {
    failed.push({
      id: a.id,
      name: a.name,
      city: a.city,
      bestScore,
      bestTitle: bestInfo?.title ?? null,
    });
    console.log(`FAILED (best score=${bestScore}): ${bestInfo?.title ?? "none"}`);
  }
}

console.log(`\n════════════════════════════════════════`);
console.log(`Found: ${results.length}/${TOP_BELARUS_ATTRACTIONS.length}`);
console.log(`Failed: ${failed.length}`);

// Save results
const output = { results, failed, generatedAt: new Date().toISOString() };
fs.writeFileSync("scripts/commons-all-search-results.json", JSON.stringify(output, null, 2));
console.log(`\nSaved to scripts/commons-all-search-results.json`);

if (failed.length > 0) {
  console.log("\nFAILED OBJECTS:");
  for (const f of failed) {
    console.log(`  [${f.id}] ${f.name} (${f.city}) — score=${f.bestScore}`);
  }
}
