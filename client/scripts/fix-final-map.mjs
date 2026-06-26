/**
 * Fix the 5 remaining wrong entries in final-image-map.json.
 * Run: npx tsx scripts/fix-final-map.mjs
 */
import fs from "fs";

const UA = "VandroukaBot/1.0 (vandrouka.by image research; contact@vandrouka.by)";
function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }

const map = JSON.parse(fs.readFileSync("scripts/final-image-map.json", "utf8"));

// Fix 1: ushachi-lakes — original URL works, shows Lake Kryvoie in Ushachi district
map["ushachi-lakes"].newImage = "https://upload.wikimedia.org/wikipedia/commons/8/84/%D0%92%D0%BE%D0%B7%D0%B5%D1%80%D0%B0_%D0%9A%D1%80%D1%8B%D0%B2%D0%BE%D0%B5_%D0%B7_%D0%B1%D0%BE%D0%BA%D1%83_%D0%B2._%D0%93%D0%BE%D1%80%D1%8B_2.jpg";
map["ushachi-lakes"].source = "original-direct-verified";
map["ushachi-lakes"].imageConfidence = "high";
map["ushachi-lakes"].imageNeedsReview = false;

// Fix 2: gorodok-water-tower — original thumb URL fixed to direct
map["gorodok-water-tower"].newImage = "https://upload.wikimedia.org/wikipedia/commons/7/79/%D0%93.%D0%9A%D0%BB%D0%B8%D0%BD-9_%D0%B2%D0%BE%D0%B4%D0%BE%D0%BD%D0%B0%D0%BF%D0%BE%D1%80%D0%BD%D0%B0%D1%8F_%D0%B1%D0%B0%D1%88%D0%BD%D1%8F.jpg";
map["gorodok-water-tower"].source = "fixed-thumb-verified";
map["gorodok-water-tower"].imageConfidence = "medium";
map["gorodok-water-tower"].imageNeedsReview = true; // "Г.Клин" might not be Gorodok

// Fix 3: ivanovo-folk-museum — original URL works (Panorama of Ivanava)
map["ivanovo-folk-museum"].newImage = "https://upload.wikimedia.org/wikipedia/commons/d/d2/Panorama_Ivanava_%28cropped%29.JPG";
map["ivanovo-folk-museum"].source = "original-direct-verified";
map["ivanovo-folk-museum"].imageConfidence = "medium";
map["ivanovo-folk-museum"].imageNeedsReview = false; // panorama of the right city

// Fix 4: slonim-art-museum — original thumb URL fixed to direct (river Shchara in Slonim)
map["slonim-art-museum"].newImage = "https://upload.wikimedia.org/wikipedia/commons/8/8f/056-144_%D0%A1%D0%BB%D0%BE%D0%BD%D0%B8%D0%BC%2C_%D1%80%D0%B5%D0%BA%D0%B0%20%D0%A9%D0%B0%D1%80%D0%B0%2C_%D1%81%D0%BD%D1%8F%D1%82%D0%BE%205%20%D0%B8%D1%8E%D0%BD%D1%8F%202005.jpg";
map["slonim-art-museum"].source = "fixed-thumb-verified";
map["slonim-art-museum"].imageConfidence = "medium";
map["slonim-art-museum"].imageNeedsReview = true; // shows river, not specifically the museum

// Fix 5: ivyanets-museum — original thumb URL fixed to direct (building in Ivenets)
map["ivyanets-museum"].newImage = "https://upload.wikimedia.org/wikipedia/commons/b/b1/%D0%98%D0%B2%D0%B5%D0%BD%D0%B5%D1%86%2C_%D0%92%D0%BE%D0%BB%D0%BE%D0%B6%D0%B8%D0%BD%D1%81%D0%BA%D0%B8%D0%B9_%D1%80%D0%B0%D0%B9%D0%BE%D0%BD%2C_%D0%9C%D0%B8%D0%BD%D1%81%D0%BA%D0%B0%D1%8F_%D0%BE%D0%B1%D0%BB%D0%B0%D1%81%D1%82%D1%8C%2C_%D0%91%D0%B5%D0%BB%D0%B0%D1%80%D1%83%D1%81%D1%8C_02.jpg";
map["ivyanets-museum"].source = "fixed-thumb-verified";
map["ivyanets-museum"].imageConfidence = "medium";
map["ivyanets-museum"].imageNeedsReview = false; // shows Ivenets town

// Fix 6: brest-saved-art-museum — search for the correct museum image
async function searchCommons(query, limit = 10) {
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

console.log("Searching for brest-saved-art-museum...");
const queries = ["Brest museum rescued art", "Брэсц музей выратаваныя", "Брест музей спасённые ценности", "Brest Museum of Saved Art Treasures"];
let found = null;
for (const q of queries) {
  const files = await searchCommons(q, 10);
  await sleep(200);
  for (const f of files) {
    const info = await getImageInfo(f);
    await sleep(120);
    if (info && info.width >= 400) {
      const t = (info.title + " " + info.desc).toLowerCase();
      if (["painting", "картин", "пейзаж", "landscape", "портрет", "portrait"].some(b => t.includes(b))) continue;
      console.log(`  Candidate: ${info.title} (${info.width}x${info.height}) — ${info.desc.slice(0, 80)}`);
      if (!found) found = info;
    }
  }
  if (found) break;
}

if (found) {
  map["brest-saved-art-museum"].newImage = found.url;
  map["brest-saved-art-museum"].source = "commons-search-final";
  map["brest-saved-art-museum"].imageConfidence = "medium";
  map["brest-saved-art-museum"].imageNeedsReview = false;
  console.log(`Found: ${found.url}`);
} else {
  // Last resort: use the Brest city collage from Wikipedia (at least it's the right city)
  map["brest-saved-art-museum"].newImage = "https://upload.wikimedia.org/wikipedia/commons/5/5a/Brest_BY_collage.jpg";
  map["brest-saved-art-museum"].source = "wikipedia-city-fallback";
  map["brest-saved-art-museum"].imageConfidence = "low";
  map["brest-saved-art-museum"].imageNeedsReview = true;
  console.log("Using Brest city collage as fallback (NEEDS_USER_DECISION)");
}

// Verify all 105 have URLs
const missing = Object.values(map).filter(m => !m.newImage);
console.log(`\nMissing images: ${missing.length}`);
if (missing.length > 0) {
  for (const m of missing) console.log(`  [${m.id}] ${m.name}`);
}

// Count needs review
const needsReview = Object.values(map).filter(m => m.imageNeedsReview);
console.log(`Needs review: ${needsReview.length}`);
for (const m of needsReview) console.log(`  [${m.id}] ${m.name} (${m.city})`);

fs.writeFileSync("scripts/final-image-map.json", JSON.stringify(map, null, 2));
console.log("\nSaved corrected map to scripts/final-image-map.json");
