/**
 * Check all attraction image URLs for validity.
 * Run: npx tsx scripts/check-images.mjs
 */
import { TOP_BELARUS_ATTRACTIONS } from "../src/constants/attractions.ts";

async function checkUrl(url, id) {
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 15000);
    const res = await fetch(url, { method: "HEAD", signal: controller.signal, redirect: "follow" });
    clearTimeout(timeout);
    return { ok: res.ok, status: res.status, finalUrl: res.url };
  } catch (e) {
    return { ok: false, status: 0, error: String(e) };
  }
}

const issues = [];
const urlMap = new Map();

for (const a of TOP_BELARUS_ATTRACTIONS) {
  const prev = urlMap.get(a.image) ?? [];
  prev.push(a.id);
  urlMap.set(a.image, prev);
}

// Check duplicates
for (const [url, ids] of urlMap) {
  if (ids.length > 1) {
    issues.push({ type: "duplicate", ids, url });
  }
}

// Check a sample of URLs (HEAD requests to Wikimedia)
let checked = 0;
for (const a of TOP_BELARUS_ATTRACTIONS) {
  const result = await checkUrl(a.image, a.id);
  checked++;
  if (!result.ok) {
    issues.push({ type: "broken", id: a.id, url: a.image, status: result.status, error: result.error });
  }
  if (checked % 10 === 0) {
    console.log(`Checked ${checked}/${TOP_BELARUS_ATTRACTIONS.length}...`);
  }
}

console.log(`\n── Total attractions: ${TOP_BELARUS_ATTRACTIONS.length}`);
console.log(`── Issues found: ${issues.length}`);
for (const i of issues) {
  if (i.type === "duplicate") {
    console.log(`[DUPLICATE] ${i.ids.join(", ")}\n  → ${i.url.slice(0, 100)}`);
  } else {
    console.log(`[BROKEN] [${i.id}] status=${i.status} ${i.error ?? ""}\n  → ${i.url.slice(0, 100)}`);
  }
}
