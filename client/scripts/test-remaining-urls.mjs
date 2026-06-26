/**
 * Test original URLs for remaining wrong-match attractions + fix broken thumb URLs.
 * Run: npx tsx scripts/test-remaining-urls.mjs
 */
import { TOP_BELARUS_ATTRACTIONS } from "../src/constants/attractions.ts";
import fs from "fs";

const UA = "VandroukaBot/1.0 (vandrouka.by image research; contact@vandrouka.by)";

async function testUrl(url) {
  try {
    const res = await fetch(url, { method: "GET", redirect: "follow", headers: { "User-Agent": UA }, signal: AbortSignal.timeout(15000) });
    const ct = res.headers.get("content-type") ?? "";
    if (res.ok && (ct.startsWith("image/") || ct.includes("octet-stream"))) {
      return { ok: true, finalUrl: res.url, status: res.status };
    }
    return { ok: false, status: res.status };
  } catch (e) { return { ok: false, error: String(e).slice(0, 80) }; }
}

// Fix thumb URL to direct URL
function fixThumbUrl(url) {
  // Pattern: /wikipedia/commons/thumb/X/XY/Filename/SIZEpx-Filename
  // Direct:  /wikipedia/commons/X/XY/Filename
  const match = url.match(/\/wikipedia\/commons\/thumb\/(.\/..)\/([^/]+)\/\d+px-/);
  if (match) {
    return url.replace(/\/wikipedia\/commons\/thumb\//, "/wikipedia/commons/").replace(/\/\d+px-[^/]+$/, "");
  }
  return url;
}

// IDs whose original URLs we should test
const TEST_IDS = [
  "gorodok-water-tower",
  "brest-saved-art-museum",
  "mogilev-ethnographic-museum",
  "ivyanets-museum",
  "slonim-art-museum",
  "ushachi-lakes",
  "ivanovo-folk-museum",
  "vetka-museum",     // original might work
  "rechitsa-embankment", // original thumb URL might work when fixed
  "orsha-town-hall",  // original thumb URL
  "mstislavl-castle-hill", // original thumb URL
  "vitebsk-historical-museum", // original thumb URL
  "nachal-of-dnieper", // original thumb URL
  "kamenyuki-pushcha-visitor", // original thumb URL
  "gomel-youth-park", // original thumb URL
  "silichi-ski", // original thumb URL
  "ivyanets-museum", // original thumb URL
  "luninets-church", // original thumb URL
  "gorodok-water-tower", // original thumb URL
];

const results = {};

for (const id of [...new Set(TEST_IDS)]) {
  const a = TOP_BELARUS_ATTRACTIONS.find(x => x.id === id);
  if (!a) continue;
  const origUrl = a.image;

  // If it's a thumb URL, also test the fixed version
  const isThumb = origUrl.includes("/thumb/");
  const fixedUrl = isThumb ? fixThumbUrl(origUrl) : origUrl;

  process.stdout.write(`[${id}] `);

  // Test original first
  let test = await testUrl(origUrl);
  if (test.ok) {
    console.log(`ORIGINAL WORKS → ${test.finalUrl.slice(-70)}`);
    results[id] = { url: test.finalUrl, source: "original-works", name: a.name, city: a.city };
    continue;
  }

  // If thumb, try fixed URL
  if (isThumb) {
    process.stdout.write(`orig broken, trying fixed... `);
    test = await testUrl(fixedUrl);
    if (test.ok) {
      console.log(`FIXED WORKS → ${test.finalUrl.slice(-70)}`);
      results[id] = { url: test.finalUrl, source: "fixed-thumb", name: a.name, city: a.city };
      continue;
    }
  }

  console.log(`BROKEN (${test.status ?? test.error})`);
  results[id] = { url: null, source: "broken", name: a.name, city: a.city, origUrl };
}

fs.writeFileSync("scripts/remaining-url-tests.json", JSON.stringify(results, null, 2));
console.log(`\n${Object.values(results).filter(r => r.url).length}/${Object.keys(results).length} work`);
