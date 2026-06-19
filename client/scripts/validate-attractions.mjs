/**
 * Validate attractions.ts data quality.
 * Run: npx tsx scripts/validate-attractions.mjs
 */

import { TOP_BELARUS_ATTRACTIONS } from "../src/constants/attractions.ts";

const BELARUS_BOUNDS = { minLat: 51.2, maxLat: 56.3, minLng: 23.1, maxLng: 32.9 };

let errors = 0;
let warnings = 0;

const ids = new Set();
const names = new Set();
const images = new Map(); // url → [ids that use it]

for (const a of TOP_BELARUS_ATTRACTIONS) {
  const tag = `[${a.id}]`;

  if (ids.has(a.id)) { console.error(`${tag} DUPLICATE ID`); errors++; }
  ids.add(a.id);

  for (const field of ["name", "nameEn", "description", "descriptionEn", "category", "city", "region"]) {
    if (!a[field]) { console.error(`${tag} MISSING ${field}`); errors++; }
  }

  if (names.has(a.name)) { console.warn(`${tag} DUPLICATE name: "${a.name}"`); warnings++; }
  names.add(a.name);

  if (!Array.isArray(a.coordinates) || a.coordinates.length !== 2) {
    console.error(`${tag} INVALID coordinates`); errors++;
  } else {
    const [lat, lng] = a.coordinates;
    if (lat < BELARUS_BOUNDS.minLat || lat > BELARUS_BOUNDS.maxLat ||
        lng < BELARUS_BOUNDS.minLng || lng > BELARUS_BOUNDS.maxLng) {
      console.warn(`${tag} coords outside Belarus: [${lat}, ${lng}]`); warnings++;
    }
    if (lat > 23 && lat < 33 && lng > 51 && lng < 57) {
      console.error(`${tag} LIKELY LAT/LNG SWAP: [${lat}, ${lng}]`); errors++;
    }
  }

  if (!a.image) {
    console.error(`${tag} MISSING image`); errors++;
  } else if (!a.image.startsWith("http")) {
    console.error(`${tag} image not a URL: ${a.image}`); errors++;
  } else {
    const list = images.get(a.image) ?? [];
    list.push(a.id);
    images.set(a.image, list);
  }

  if (typeof a.rating !== "number" || a.rating < 1 || a.rating > 5) {
    console.warn(`${tag} suspicious rating: ${a.rating}`); warnings++;
  }
}

for (const [url, affected] of images) {
  if (affected.length > 1) {
    console.warn(`SHARED IMAGE (${affected.length}x): ${affected.join(", ")}\n  → ${url.slice(0, 90)}`);
    warnings++;
  }
}

console.log(`\n── Total attractions : ${TOP_BELARUS_ATTRACTIONS.length}`);
console.log(`── Errors            : ${errors}`);
console.log(`── Warnings          : ${warnings}`);
if (errors > 0) process.exit(1);
