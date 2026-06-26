/**
 * Comprehensive validation script for Planner images.
 * Checks: missing images, placeholders, duplicates, broken URLs, metadata, needs review.
 *
 * Run: npx tsx scripts/validate-planner-images.mjs
 */
import { TOP_BELARUS_ATTRACTIONS, IMAGE_METADATA } from "../src/constants/attractions.ts";
import { SAMPLE_ACTIVITIES } from "../src/constants.ts";

const EMOJI_REGEX = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u;
const errors = [];
const warnings = [];
const needsReview = [];

// ── Check 1: Every attraction has imageUrl ──
for (const a of TOP_BELARUS_ATTRACTIONS) {
  if (!a.image) {
    errors.push(`[${a.id}] MISSING image URL`);
  } else if (!a.image.startsWith("http")) {
    errors.push(`[${a.id}] image URL is not http(s): ${a.image.slice(0, 80)}`);
  }
}

// ── Check 2: No emoji/lock placeholder as final image ──
for (const a of TOP_BELARUS_ATTRACTIONS) {
  if (a.image && EMOJI_REGEX.test(a.image)) {
    errors.push(`[${a.id}] EMOJI in image URL (placeholder as final): ${a.image.slice(0, 80)}`);
  }
  if (a.image && a.image.includes("🔒")) {
    errors.push(`[${a.id}] LOCK EMOJI as final image`);
  }
}

// ── Check 3: Duplicate images ──
const imageMap = new Map();
for (const a of TOP_BELARUS_ATTRACTIONS) {
  // Normalize URLs for comparison (strip Special:FilePath vs direct URL differences)
  let normalized = a.image;
  const fpMatch = normalized.match(/Special:FilePath\/(.*)$/);
  if (fpMatch) {
    normalized = `upload.wikimedia.org/${decodeURIComponent(fpMatch[1]).replace(/ /g, "_")}`;
  } else {
    normalized = normalized.replace(/^https?:\/\//, "").replace(/^www\./, "");
  }

  const existing = imageMap.get(normalized) ?? [];
  existing.push(a.id);
  imageMap.set(normalized, existing);
}
for (const [url, ids] of imageMap) {
  if (ids.length > 1) {
    warnings.push(`DUPLICATE IMAGE (${ids.length}x): ${ids.join(", ")} → ${url.slice(0, 80)}`);
  }
}

// ── Check 4: Category placeholder mapping ──
const SUBCATEGORIES = new Set(TOP_BELARUS_ATTRACTIONS.map(a => a.category));
const KNOWN_EMOJI_MAP = new Set([
  "castle", "palace", "church", "nature", "museum", "fortress", "industrial", "estate",
  "park", "forest", "lake", "river", "canal", "religious", "monastery", "memorial",
  "food", "restaurant", "cafe", "hotel", "transport", "station", "theater", "circus",
  "entertainment", "city",
]);
for (const cat of SUBCATEGORIES) {
  if (!KNOWN_EMOJI_MAP.has(cat)) {
    warnings.push(`NO EMOJI MAPPING for subcategory: ${cat}`);
  }
}

// ── Check 5: Image metadata exists ──
for (const a of TOP_BELARUS_ATTRACTIONS) {
  const meta = IMAGE_METADATA[a.id];
  if (!meta) {
    warnings.push(`[${a.id}] NO image metadata`);
  } else {
    if (!meta.imageSource) warnings.push(`[${a.id}] metadata missing imageSource`);
    if (!meta.imageVerifiedAt) warnings.push(`[${a.id}] metadata missing imageVerifiedAt`);
    if (!meta.imageConfidence) warnings.push(`[${a.id}] metadata missing imageConfidence`);
  }
}

// ── Check 6: Objects needing review ──
for (const a of TOP_BELARUS_ATTRACTIONS) {
  const meta = IMAGE_METADATA[a.id];
  if (meta?.imageNeedsReview) {
    needsReview.push({
      id: a.id,
      name: a.name,
      city: a.city,
      reason: `Confidence: ${meta.imageConfidence}, Source: ${meta.imageSource}`,
    });
  }
}

// ── Check 7: All URLs use direct upload.wikimedia.org (not Special:FilePath) ──
for (const a of TOP_BELARUS_ATTRACTIONS) {
  if (a.image && a.image.includes("Special:FilePath")) {
    warnings.push(`[${a.id}] Uses Special:FilePath redirect URL (should be direct): ${a.image.slice(0, 80)}`);
  }
  if (a.image && a.image.includes("/thumb/")) {
    warnings.push(`[${a.id}] Uses thumb URL (should be direct): ${a.image.slice(0, 80)}`);
  }
}

// ── Check 8: SAMPLE_ACTIVITIES have images ──
for (const act of SAMPLE_ACTIVITIES) {
  if (!act.image) {
    errors.push(`[activity:${act.id}] SAMPLE_ACTIVITY missing image`);
  }
}

// ── Report ──
console.log("═══════════════════════════════════════════════════════════");
console.log("  PLANNER IMAGE VALIDATION REPORT");
console.log("═══════════════════════════════════════════════════════════\n");

console.log(`Total attractions:  ${TOP_BELARUS_ATTRACTIONS.length}`);
console.log(`Total activities:   ${SAMPLE_ACTIVITIES.length}`);
console.log(`Errors:             ${errors.length}`);
console.log(`Warnings:           ${warnings.length}`);
console.log(`Needs review:       ${needsReview.length}`);

if (errors.length > 0) {
  console.log("\n── ERRORS ──");
  for (const e of errors) console.log(`  ❌ ${e}`);
}

if (warnings.length > 0) {
  console.log("\n── WARNINGS ──");
  for (const w of warnings) console.log(`  ⚠️  ${w}`);
}

if (needsReview.length > 0) {
  console.log("\n── NEEDS USER DECISION ──");
  for (const r of needsReview) {
    console.log(`  🔍 [${r.id}] ${r.name} (${r.city}) — ${r.reason}`);
  }
}

// ── Summary ──
console.log("\n── SUMMARY ──");
console.log(`  Missing images:        ${errors.filter(e => e.includes("MISSING")).length}`);
console.log(`  Emoji placeholders:    ${errors.filter(e => e.includes("EMOJI")).length}`);
console.log(`  Lock emoji:            ${errors.filter(e => e.includes("LOCK")).length}`);
console.log(`  Duplicates:            ${warnings.filter(w => w.includes("DUPLICATE")).length}`);
console.log(`  Special:FilePath URLs: ${warnings.filter(w => w.includes("Special:FilePath")).length}`);
console.log(`  Thumb URLs:            ${warnings.filter(w => w.includes("thumb")).length}`);

const passed = errors.length === 0;
console.log(`\n  RESULT: ${passed ? "✅ PASS" : "❌ FAIL"}`);
if (!passed) process.exit(1);
