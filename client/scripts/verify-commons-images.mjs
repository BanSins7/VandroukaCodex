/**
 * Verify attraction images via Wikimedia Commons API and find direct URLs.
 * Run: npx tsx scripts/verify-commons-images.mjs
 */
import { TOP_BELARUS_ATTRACTIONS } from "../src/constants/attractions.ts";
import crypto from "crypto";

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

function md5(str) {
  return crypto.createHash("md5").update(str).digest("hex");
}

function specialFilePathToDirectUrl(specialUrl) {
  const match = specialUrl.match(/Special:FilePath\/(.*)$/);
  if (!match) return specialUrl;
  const filename = decodeURIComponent(match[1]);
  const hash = md5(filename);
  const path = `${hash[0]}/${hash[0]}${hash[1]}/${encodeURIComponent(filename)}`;
  return `https://upload.wikimedia.org/wikipedia/commons/${path}`;
}

async function verifyViaApi(filename) {
  const url = `https://commons.wikimedia.org/w/api.php?action=query&titles=File:${encodeURIComponent(filename)}&prop=imageinfo&iiprop=url|size|mime&format=json&origin=*`;
  try {
    const res = await fetch(url);
    const data = await res.json();
    const pages = data.query.pages;
    const page = pages[Object.keys(pages)[0]];
    if (page.missing !== undefined) return null;
    const ii = page.imageinfo?.[0];
    return ii ? { url: ii.url, width: ii.width, height: ii.height, mime: ii.mime } : null;
  } catch (e) {
    return null;
  }
}

const errors = [];
const fixed = [];

for (const a of TOP_BELARUS_ATTRACTIONS) {
  const imageUrl = a.image;
  
  if (imageUrl.includes("upload.wikimedia.org")) {
    // Already direct URL, just verify it via HEAD
    try {
      const controller = new AbortController();
      const t = setTimeout(() => controller.abort(), 15000);
      const res = await fetch(imageUrl, { method: "HEAD", signal: controller.signal });
      clearTimeout(t);
      if (!res.ok) {
        errors.push({ id: a.id, name: a.name, city: a.city, problem: `HEAD ${res.status}`, url: imageUrl });
      }
    } catch (e) {
      errors.push({ id: a.id, name: a.name, city: a.city, problem: `HEAD error: ${e.message}`, url: imageUrl });
    }
    continue;
  }

  // For Special:FilePath URLs, try API lookup
  const match = imageUrl.match(/Special:FilePath\/(.*)$/);
  if (match) {
    const decodedFilename = decodeURIComponent(match[1]);
    const info = await verifyViaApi(decodedFilename);
    await sleep(200);
    if (!info) {
      errors.push({ id: a.id, name: a.name, city: a.city, problem: "Not found on Commons", url: imageUrl, filename: decodedFilename });
    } else {
      fixed.push({ id: a.id, name: a.name, directUrl: info.url, oldUrl: imageUrl });
    }
  } else {
    errors.push({ id: a.id, name: a.name, city: a.city, problem: "Unknown URL format", url: imageUrl });
  }
}

console.log(`\n── Total: ${TOP_BELARUS_ATTRACTIONS.length}`);
console.log(`── Verified & fixed: ${fixed.length}`);
console.log(`── Errors: ${errors.length}\n`);

if (errors.length > 0) {
  console.log("ERRORS:");
  for (const e of errors) {
    console.log(`  [${e.id}] ${e.name} (${e.city}): ${e.problem}`);
    console.log(`    File: ${e.filename ?? ""}`);
    console.log(`    URL: ${e.url.slice(0, 120)}`);
  }
}

// Output fixed as JSON for programmatic use
console.log("\n\nFIXED_URLS_JSON:");
console.log(JSON.stringify(fixed.map(x => ({ id: x.id, directUrl: x.directUrl })), null, 2));
