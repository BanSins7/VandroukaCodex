/**
 * Auto-search Wikimedia Commons for images for each attraction.
 * Run: npx tsx scripts/search-commons-images.mjs
 */
import { TOP_BELARUS_ATTRACTIONS } from "../src/constants/attractions.ts";
import fs from "fs";

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

async function searchCommons(query) {
  const url = `https://commons.wikimedia.org/w/api.php?action=query&generator=search&gsrsearch=${encodeURIComponent(query)}&gsrnamespace=6&prop=imageinfo&iiprop=url|size|mime&format=json&origin=*`;
  try {
    const res = await fetch(url);
    const data = await res.json();
    if (!data.query?.pages) return null;
    const pages = Object.values(data.query.pages);
    pages.sort((a, b) => (a.index ?? 0) - (b.index ?? 0));
    const best = pages[0];
    if (!best?.imageinfo?.[0]?.url) return null;
    return {
      title: best.title,
      url: best.imageinfo[0].url,
      width: best.imageinfo[0].width,
      height: best.imageinfo[0].height,
    };
  } catch (e) {
    return null;
  }
}

const results = [];
const failed = [];

for (const a of TOP_BELARUS_ATTRACTIONS) {
  let result = null;

  // Try English name + city + Belarus
  const q1 = `${a.nameEn} ${a.city} Belarus`;
  result = await searchCommons(q1);
  await sleep(300);

  if (!result) {
    const q2 = `${a.name} ${a.city} Беларусь`;
    result = await searchCommons(q2);
    await sleep(300);
  }

  if (!result) {
    const q3 = `${a.nameEn} Belarus`;
    result = await searchCommons(q3);
    await sleep(300);
  }

  if (!result) {
    const q4 = `${a.name} Беларусь`;
    result = await searchCommons(q4);
    await sleep(300);
  }

  if (result) {
    results.push({
      id: a.id,
      name: a.name,
      city: a.city,
      query: q1,
      title: result.title,
      url: result.url,
      width: result.width,
      height: result.height,
    });
  } else {
    failed.push({ id: a.id, name: a.name, city: a.city, queries: [q1] });
  }

  console.log(`${results.length + failed.length}/${TOP_BELARUS_ATTRACTIONS.length} ${a.id}: ${result ? "OK" : "FAIL"}`);
}

fs.writeFileSync("scripts/commons-search-results.json", JSON.stringify({ results, failed }, null, 2));
console.log(`\nDone. Success: ${results.length}, Failed: ${failed.length}`);
