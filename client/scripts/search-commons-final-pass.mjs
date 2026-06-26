/**
 * Final pass: test original URLs for failed ones + targeted searches for wrong matches.
 * Run: npx tsx scripts/search-commons-final-pass.mjs
 */
import { TOP_BELARUS_ATTRACTIONS } from "../src/constants/attractions.ts";
import fs from "fs";

const UA = "VandroukaBot/1.0 (vandrouka.by image research; contact@vandrouka.by)";
function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }

async function testUrl(url) {
  try {
    const res = await fetch(url, { method: "GET", redirect: "follow", headers: { "User-Agent": UA }, signal: AbortSignal.timeout(15000) });
    const ct = res.headers.get("content-type") ?? "";
    if (res.ok && (ct.startsWith("image/") || ct.includes("octet-stream"))) {
      return { ok: true, finalUrl: res.url, status: res.status, contentType: ct };
    }
    return { ok: false, status: res.status, contentType: ct };
  } catch (e) { return { ok: false, error: String(e).slice(0, 100) }; }
}

async function searchCommons(query, limit = 15) {
  const params = new URLSearchParams({
    action: "query", format: "json", origin: "*",
    list: "search", srsearch: query, srnamespace: "6", srlimit: String(limit),
  });
  try {
    const res = await fetch(`https://commons.wikimedia.org/w/api.php?${params}`, { headers: { "User-Agent": UA } });
    if (!res.ok) return [];
    const data = await res.json();
    return (data.query?.search ?? []).map(r => r.title.replace(/^File:/, ""));
  } catch { return []; }
}

async function getImageInfo(filename) {
  const params = new URLSearchParams({
    action: "query", format: "json", origin: "*",
    titles: `File:${filename}`, prop: "imageinfo",
    iiprop: "url|size|mime|extmetadata", iiurlwidth: "800",
  });
  try {
    const res = await fetch(`https://commons.wikimedia.org/w/api.php?${params}`, { headers: { "User-Agent": UA } });
    if (!res.ok) return null;
    const data = await res.json();
    const pages = data.query?.pages ?? {};
    const page = pages[Object.keys(pages)[0]];
    if (page?.missing !== undefined) return null;
    const ii = page.imageinfo?.[0];
    if (!ii || !ii.mime?.startsWith("image/") || ii.mime === "image/svg+xml") return null;
    const meta = ii.extmetadata ?? {};
    return {
      title: page.title, url: ii.url, width: ii.width, height: ii.height,
      desc: meta.ImageDescription?.value?.replace(/<[^>]*>/g, "").slice(0, 300) ?? "",
      license: meta.LicenseShortName?.value?.replace(/<[^>]*>/g, "") ?? "",
      author: meta.Artist?.value?.replace(/<[^>]*>/g, "").trim().slice(0, 100) ?? "",
    };
  } catch { return null; }
}

// ── 1. Test original URLs for 7 failed attractions ──
const FAILED_IDS = ["soligorsk-heaps", "turov-church-ruins", "turov-meadows", "gorodok-water-tower", "rogachev-mound", "sporovsky-reserve", "stolin-embankment"];

// ── 2. Wrong third-pass results needing re-search ──
const WRONG_IDS = {
  "brest-saved-art-museum": ["Брест Ленин музей спасённых", "Brest Lenin museum rescued art building", "Брэст museum выратаваных будынак"],
  "mogilev-ethnographic-museum": ["Могилёвский областной краеведческий музей здание", "Mogilev regional museum building photo", "Магілёўскі краязнаўчы музей будынак"],
  "ivyanets-museum": ["Ивенец музей будынак", "Ivenets museum building photo", "Івянец музей будынак"],
  "ivanovo-folk-museum": ["Музей белорусского народного искусства Раубичи", "Museum Belarusian folk art Raubichi", "Іванава музей народнага мастацтва будынак"],
  "slonim-art-museum": ["Слоним музей изобразительных искусств здание", "Slonim art museum building", "Слонім музей выяўленчых мастацтваў"],
  "ushachi-lakes": ["Ушачи озеро природа", "Ushachi lake nature Belarus", "Ушачы возера прырода Беларусь"],
};

const results = {};

// Test original URLs for failed ones
console.log("=== Testing original URLs for failed attractions ===");
for (const id of FAILED_IDS) {
  const a = TOP_BELARUS_ATTRACTIONS.find(x => x.id === id);
  process.stdout.write(`[${id}] testing original URL... `);
  const test = await testUrl(a.image);
  if (test.ok) {
    console.log(`WORKS → ${test.finalUrl.slice(-60)}`);
    results[id] = { url: test.finalUrl, source: "original-verified", name: a.name, city: a.city, region: a.region, category: a.category };
  } else {
    console.log(`BROKEN (${test.status ?? test.error})`);
    // Try Commons search
    const queries = {
      "soligorsk-heaps": ["Soligorsk", "Солигорск отвал", "Салігорск"],
      "turov-church-ruins": ["Turov ruins", "Туров руины", "Туров кресты каменные"],
      "turov-meadows": ["Turov Pripyat meadow", "Туров луг Припять", "Тураў луг"],
      "gorodok-water-tower": ["Городок Могилёвская башня", "Haradok Mahilyow tower", "Гарадок вугальная вежа"],
      "rogachev-mound": ["Рогачёв Курган", "Rogachev mound memorial", "Рагачоў Курган Славы мемориал"],
      "sporovsky-reserve": ["Sporovo reserve Belarus", "Спорово заказник", "Спарова лугі птушкі"],
      "stolin-embankment": ["Stolin Horyn river", "Столин Горынь набережная", "Столін рака Гарынь"],
    };
    let found = null;
    for (const q of (queries[id] ?? [])) {
      const files = await searchCommons(q, 10);
      await sleep(200);
      for (const f of files) {
        const info = await getImageInfo(f);
        await sleep(120);
        if (info && info.width >= 400) {
          found = info;
          break;
        }
      }
      if (found) break;
    }
    if (found) {
      console.log(`  FOUND via search: ${found.title}`);
      results[id] = { url: found.url, source: "commons-search", name: a.name, city: a.city, region: a.region, category: a.category, title: found.title, desc: found.desc, license: found.license, author: found.author, width: found.width, height: found.height };
    } else {
      console.log(`  STILL FAILED`);
      results[id] = { url: null, source: "failed", name: a.name, city: a.city, region: a.region, category: a.category };
    }
  }
}

// Re-search wrong third-pass results
console.log("\n=== Re-searching wrong matches ===");
for (const [id, queries] of Object.entries(WRONG_IDS)) {
  const a = TOP_BELARUS_ATTRACTIONS.find(x => x.id === id);
  process.stdout.write(`[${id}] ${a.name}... `);
  let best = null;
  for (const q of queries) {
    const files = await searchCommons(q, 10);
    await sleep(200);
    for (const f of files) {
      const info = await getImageInfo(f);
      await sleep(120);
      if (!info || info.width < 400) continue;
      const t = (info.title + " " + info.desc).toLowerCase();
      if (["stamp", "coin", "портрет", "portrait", "герб", "coat of arms", "карта", "map"].some(b => t.includes(b))) continue;
      let score = 0;
      if (t.includes(a.city.toLowerCase())) score += 5;
      if (info.width >= 1000) score += 2;
      if (score > (best?.score ?? -1)) best = { ...info, score };
    }
    if (best?.score >= 5) break;
  }
  if (best && best.score >= 2) {
    console.log(`FOUND (score=${best.score}): ${best.title}`);
    results[id] = { url: best.url, source: "commons-research", name: a.name, city: a.city, region: a.region, category: a.category, title: best.title, desc: best.desc, license: best.license, author: best.author, width: best.width, height: best.height };
  } else {
    console.log(`FAILED (best=${best?.score ?? -1})`);
    results[id] = { url: null, source: "failed", name: a.name, city: a.city, region: a.region, category: a.category };
  }
}

// Save
const output = { results, generatedAt: new Date().toISOString() };
fs.writeFileSync("scripts/commons-final-pass-results.json", JSON.stringify(output, null, 2));
console.log(`\nSaved to scripts/commons-final-pass-results.json`);
console.log("\nSummary:");
for (const [id, r] of Object.entries(results)) {
  console.log(`  [${id}] ${r.source}: ${r.url ? r.url.slice(-60) : "FAILED"}`);
}
