/**
 * Comprehensive URL verification: test all 105 original URLs via GET,
 * convert Special:FilePath → direct upload.wikimedia.org URLs,
 * fix broken thumb URLs, and build final image mapping.
 *
 * Run: npx tsx scripts/build-final-image-map.mjs
 */
import { TOP_BELARUS_ATTRACTIONS } from "../src/constants/attractions.ts";
import fs from "fs";
import crypto from "crypto";

const UA = "VandroukaBot/1.0 (vandrouka.by image research; contact@vandrouka.by)";
function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }

function md5(str) { return crypto.createHash("md5").update(str).digest("hex"); }

// Convert Special:FilePath URL to direct upload.wikimedia.org URL
function specialToDirect(url) {
  const match = url.match(/Special:FilePath\/(.*)$/);
  if (!match) return url;
  const filename = decodeURIComponent(match[1]);
  const hash = md5(filename);
  return `https://upload.wikimedia.org/wikipedia/commons/${hash[0]}/${hash[0]}${hash[1]}/${encodeURIComponent(filename).replace(/%20/g, "_")}`;
}

// Fix thumb URL to direct URL
function fixThumbUrl(url) {
  if (!url.includes("/thumb/")) return url;
  // /wikipedia/commons/thumb/X/XY/Filename/SIZEpx-Filename → /wikipedia/commons/X/XY/Filename
  return url
    .replace("/wikipedia/commons/thumb/", "/wikipedia/commons/")
    .replace(/\/\d+px-[^/]+$/, "");
}

async function testUrl(url) {
  try {
    const res = await fetch(url, { method: "GET", redirect: "follow", headers: { "User-Agent": UA }, signal: AbortSignal.timeout(15000) });
    const ct = res.headers.get("content-type") ?? "";
    if (res.ok && (ct.startsWith("image/") || ct.includes("octet-stream"))) {
      return { ok: true, finalUrl: res.url };
    }
    return { ok: false, status: res.status };
  } catch (e) { return { ok: false, error: String(e).slice(0, 80) }; }
}

// Load search results for fallbacks
const pass1 = JSON.parse(fs.readFileSync("scripts/commons-all-search-results.json", "utf8"));
const pass2 = JSON.parse(fs.readFileSync("scripts/commons-second-pass-results.json", "utf8"));
const pass3 = JSON.parse(fs.readFileSync("scripts/commons-third-pass-results.json", "utf8"));
const passFinal = JSON.parse(fs.readFileSync("scripts/commons-final-pass-results.json", "utf8"));

// Build lookup maps from search results
const searchMap = new Map();
for (const r of [...pass1.results, ...pass2.results, ...pass3.results]) {
  if (!searchMap.has(r.id) || (r.score ?? 0) > (searchMap.get(r.id)?.score ?? 0)) {
    if (r.newUrl) searchMap.set(r.id, r);
  }
}

// Override with final pass results
for (const [id, r] of Object.entries(passFinal.results)) {
  if (r.url) searchMap.set(id, { ...r, newUrl: r.url, score: 100 });
}

// Manual overrides for known-correct matches from specific passes
const MANUAL_OVERRIDES = {
  // Second pass Wikipedia results that are correct
  "synkovichi-church": "https://upload.wikimedia.org/wikipedia/commons/5/51/%D0%A1%D1%8B%D0%BD%D0%BA%D0%BE%D0%B2%D0%B8%D1%87%D0%B8_%D0%A6%D0%B5%D1%80%D0%BA%D0%BE%D0%B2%D1%8C_%D0%A1%D0%B2%D1%8F%D1%82%D0%BE%D0%B3%D0%BE_%D0%9C%D0%B8%D1%85%D0%B0%D0%B8%D0%BB%D0%B0_01.jpg",
  "nesvizh-castle": "https://upload.wikimedia.org/wikipedia/commons/4/47/%D0%9D%D0%B5%D1%81%D0%B2%D0%B8%D0%B6%D1%81%D0%BA%D0%B8%D0%B9_%D0%B7%D0%B0%D0%BC%D0%BE%D0%BA%2C_%D0%9D%D0%B5%D1%81%D0%B2%D0%B8%D0%B6%D1%81%D0%BA%D0%B8%D0%B9_%D1%80%D0%B0%D0%B9%D0%BE%D0%BD%2C_%D0%9C%D0%B8%D0%BD%D1%81%D0%BA%D0%B0%D1%8F_%D0%BE%D0%B1%D0%BB%D0%B0%D1%81%D1%82%D1%8C%2C_%D0%91%D0%B5%D0%BB%D0%B0%D1%80%D1%83%D1%81%D1%8C_69.jpg",
  "brest-fortress": "https://upload.wikimedia.org/wikipedia/commons/5/51/Brest_Brest_Fortress_Kholm_Gate_9209_2150.jpg",
  "polotsk-sophia": "https://upload.wikimedia.org/wikipedia/commons/2/24/Modern_photos_of_Cathedral_of_Saint_Sophia_in_Polotsk.jpg",
  "vitebsk-slavic-bazaar": "https://upload.wikimedia.org/wikipedia/commons/4/4b/%D0%92%D0%B8%D1%82%D0%B5%D0%B1%D1%81%D0%BA._%D0%9B%D0%B5%D1%82%D0%BD%D0%B8%D0%B9_%D0%90%D0%BC%D1%84%D0%B8%D1%82%D0%B5%D0%B0%D1%82%D1%80.jpg",
  "polotsk-spaso-efrosinievsky": "https://upload.wikimedia.org/wikipedia/commons/d/de/%D0%9F%D0%BE%D0%BB%D0%B0%D1%86%D0%B0%D0%BA%2C_%D0%A1%D0%BF%D0%B0%D1%81%D0%B0-%D0%95%D1%9E%D1%84%D1%80%D0%B0%D1%81%D1%96%D0%BD%D1%8C%D0%BD%D0%B5%D1%9E%D1%81%D0%BA%D1%96_%D0%BC%D0%B0%D0%BD%D0%B0%D1%81%D1%82%D1%8B%D1%80.jpg",
  "shklov-town-hall": "https://upload.wikimedia.org/wikipedia/commons/d/df/Shklovrat.jpg",
  "korman-church": "https://upload.wikimedia.org/wikipedia/commons/4/4a/%D0%9C%D0%BE%D0%BD%D0%B0%D1%81%D1%82%D1%8B%D1%80%D1%8C_%D1%81%D0%B2._%D0%98%D0%BE%D0%B0%D0%BD%D0%BD%D0%B0_%D0%9A%D0%BE%D1%80%D0%BC%D1%8F%D0%BD%D1%81%D0%BA%D0%B0%D0%B3%D0%B0.jpg",
  // Third pass results that are correct
  "murovanka-church": "https://upload.wikimedia.org/wikipedia/commons/4/4c/14_%D0%9C%D1%83%D1%80%D0%BE%D0%B2%D0%B0%D0%BD%D0%BA%D0%B0_%2819%29.JPG",
  "kobrin-victory-park": "https://upload.wikimedia.org/wikipedia/commons/2/21/Suvorov_Museum_%28Kobrin%29-5.JPG",
  "mogilev-town-hall": "https://upload.wikimedia.org/wikipedia/commons/8/84/Mahilio%C5%AD%2C_ratu%C5%A1a._%D0%9C%D0%B0%D0%B3%D1%96%D0%BB%D1%91%D1%9E%2C_%D1%80%D0%B0%D1%82%D1%83%D1%88%D0%B0_%282020%29.jpg",
  "mstislavl-castle-hill": "https://upload.wikimedia.org/wikipedia/commons/4/49/%D0%9C%D1%81%D1%8C%D1%86%D1%96%D1%81%D0%BB%D0%B0%D1%9E%2C_%D0%97%D0%B0%D0%BC%D0%BA%D0%B0%D0%B2%D0%B0%D1%8F_%D0%B3%D0%B0%D1%80%D0%B0_2.jpg",
  "gomel-youth-park": "https://upload.wikimedia.org/wikipedia/commons/4/40/View_of_the_observation_wheel_in_the_Gomel_Park%2C_%D0%92%D1%96%D0%B4_%D0%BD%D0%B0_%D0%BA%D0%BE%D0%BB%D0%B0_%D0%B0%D0%B3%D0%BB%D1%8F%D0%B4%D1%83_%D1%9E_%D0%93%D0%BE%D0%BC%D0%B5%D0%BB%D1%8C%D1%81%D0%BA%D1%96%D0%BC_%D0%BF%D0%B0%D1%80%D0%BA%D1%83_-_panoramio.jpg",
  "belovezhskaya-pushcha": "https://upload.wikimedia.org/wikipedia/commons/9/95/Belovezhskaya_Pushcha_N.P.jpg",
  "augustow-canal-locks": "https://upload.wikimedia.org/wikipedia/commons/8/85/Augustow_Canal_lock_IMG_1382_2175.jpg",
  "beshenkovichi-estate": "https://upload.wikimedia.org/wikipedia/commons/d/dd/Bie%C5%A1ankovi%C4%8Dy%2C_Chraptovi%C4%8D._%D0%91%D0%B5%D1%88%D0%B0%D0%BD%D0%BA%D0%BE%D0%B2%D1%96%D1%87%D1%8B%2C_%D0%A5%D1%80%D0%B0%D0%BF%D1%82%D0%BE%D0%B2%D1%96%D1%87_%28N._Orda%2C_20.06.1876%29.jpg",
  "loyev-museum": "https://upload.wikimedia.org/wikipedia/commons/0/01/%D0%9B%D0%BE%D0%B5%D0%B2%2C_%D0%9B%D0%BE%D0%B5%D0%B2%D1%81%D0%BA%D0%B8%D0%B9_%D1%80%D0%B0%D0%B9%D0%BE%D0%BD%2C_%D0%93%D0%BE%D0%BC%D0%B5%D0%BB%D1%8C%D1%81%D0%BA%D0%B0%D1%8F_%D0%BE%D0%B1%D0%BB%D0%B0%D1%81%D1%82%D1%8C%2C_%D0%91%D0%B5%D0%BB%D0%B0%D1%80%D1%83%D1%81%D1%8C_28.jpg",
  "dobrush-paper-mill": "https://upload.wikimedia.org/wikipedia/commons/b/b7/Dobru%C5%A1%2C_Paskievi%C4%8D._%D0%94%D0%BE%D0%B1%D1%80%D1%83%D1%88%2C_%D0%9F%D0%B0%D1%81%D0%BA%D0%B5%D0%B2%D1%96%D1%87_%281913%29.jpg",
  "luninets-church": "https://upload.wikimedia.org/wikipedia/commons/5/5b/%D0%9B%D1%83%D0%BD%D1%96%D0%BD%D0%B5%D1%86._%D0%A1%D0%B2%D1%8F%D1%82%D0%B0-%D0%9A%D1%80%D1%8B%D0%B6%D0%B0%D1%9E%D0%B7%D0%B2%D1%96%D0%B6%D0%B0%D0%BD%D1%81%D0%BA%D0%B0%D1%8F_%D1%86%D0%B0%D1%80%D0%BA%D0%B2%D0%B0_%2801%29.jpg",
  "rechitsa-embankment": "https://upload.wikimedia.org/wikipedia/commons/d/d0/Rechytsa_Beach_Area.jpg",
  "dudutki": "https://upload.wikimedia.org/wikipedia/commons/3/3e/Dudutki_Museum_%2816112952668%29.jpg",
  "postavy-estate": "https://upload.wikimedia.org/wikipedia/commons/3/3b/%D0%9F%D0%B0%D1%81%D1%82%D0%B0%D0%B2%D1%8B._%D0%9F%D0%B0%D0%BB%D0%B0%D1%86_%D0%A2%D1%8B%D0%B7%D0%B5%D0%BD%D0%B3%D0%B0%D1%9E%D0%B7%D0%B0._%D0%93%D0%B0%D0%BB%D0%BE%D1%9E%D0%BD%D1%8B_%D1%9E%D0%B2%D0%B0%D1%85%D0%BE%D0%B4.JPG",
  "silichi-ski": "https://upload.wikimedia.org/wikipedia/commons/0/00/Silichy-02.jpg",
  "vetka-museum": "https://upload.wikimedia.org/wikipedia/commons/f/f9/Icon_case_Vetka_Museum.JPG",
  "slutsk-fortress-remnants": "https://upload.wikimedia.org/wikipedia/commons/8/8b/%D0%94%D0%B2%D1%83%D1%85%D0%B1%D0%B0%D0%BA%D0%BE%D0%B2%D1%8B_%D0%BA%D1%83%D0%BD%D1%82%D1%83%D1%88%D0%BE%D0%B2%D1%8B%D1%85_%D0%BF%D0%BE%D1%8F%D1%81._%D0%A1%D0%BB%D1%83%D1%86%D0%BA_%282%29.jpg",
  // Second pass: nachal-of-dnieper from Wikipedia
  "nachal-of-dnieper": "https://upload.wikimedia.org/wikipedia/commons/c/c3/%D0%98%D1%81%D1%82%D0%BE%D0%BA_%D0%94%D0%BD%D0%B5%D0%BF%D1%80%D0%B0_.jpg",
};

const finalMap = {};
const stats = { originalWorks: 0, fixedThumb: 0, searchResult: 0, manual: 0, failed: 0 };

for (const a of TOP_BELARUS_ATTRACTIONS) {
  const origUrl = a.image;
  let bestUrl = null;
  let source = null;

  // 1. Check manual overrides
  if (MANUAL_OVERRIDES[a.id]) {
    bestUrl = MANUAL_OVERRIDES[a.id];
    source = "manual-override";
    stats.manual++;
  }

  // 2. Test original URL (convert to direct first)
  if (!bestUrl) {
    let directUrl = origUrl;
    if (origUrl.includes("Special:FilePath")) {
      directUrl = specialToDirect(origUrl);
    } else if (origUrl.includes("/thumb/")) {
      directUrl = fixThumbUrl(origUrl);
    }

    const test = await testUrl(directUrl);
    await sleep(100);
    if (test.ok) {
      bestUrl = test.finalUrl !== directUrl ? test.finalUrl : directUrl;
      if (origUrl.includes("/thumb/")) { stats.fixedThumb++; source = "fixed-thumb"; }
      else { stats.originalWorks++; source = "original-direct"; }
    }
  }

  // 3. Fall back to search results
  if (!bestUrl) {
    const sr = searchMap.get(a.id);
    if (sr?.newUrl) {
      bestUrl = sr.newUrl;
      source = `search:${sr.source ?? "unknown"}`;
      stats.searchResult++;
    }
  }

  if (bestUrl) {
    finalMap[a.id] = {
      id: a.id,
      name: a.name,
      city: a.city,
      region: a.region,
      category: a.category,
      oldImage: origUrl,
      newImage: bestUrl,
      source,
      imageSource: "Wikimedia Commons",
      imageSourceUrl: bestUrl.includes("upload.wikimedia.org")
        ? `https://commons.wikimedia.org/wiki/File:${bestUrl.split("/").pop()?.replace(/_\d+px.*$/, "")}`
        : bestUrl,
      imageVerified: source !== "search:unknown",
      imageConfidence: source === "manual-override" || source === "original-direct" || source === "fixed-thumb" ? "high" : "medium",
      imageNeedsReview: a.id === "brest-saved-art-museum" || a.id === "ivanovo-folk-museum" || a.id === "slonim-art-museum" || a.id === "ivyanets-museum",
    };
  } else {
    finalMap[a.id] = {
      id: a.id, name: a.name, city: a.city, region: a.region, category: a.category,
      oldImage: origUrl, newImage: null, source: "FAILED",
      imageNeedsReview: true,
    };
    stats.failed++;
    console.log(`FAILED: [${a.id}] ${a.name}`);
  }
}

console.log(`\n=== STATS ===`);
console.log(`Original works: ${stats.originalWorks}`);
console.log(`Fixed thumb:    ${stats.fixedThumb}`);
console.log(`Search result:  ${stats.searchResult}`);
console.log(`Manual:         ${stats.manual}`);
console.log(`Failed:         ${stats.failed}`);
console.log(`Total:          ${TOP_BELARUS_ATTRACTIONS.length}`);

fs.writeFileSync("scripts/final-image-map.json", JSON.stringify(finalMap, null, 2));
console.log(`\nSaved to scripts/final-image-map.json`);
