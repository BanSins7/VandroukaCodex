/**
 * Apply final image URLs from final-image-map.json to attractions.ts.
 * Replaces old image URLs with verified direct upload.wikimedia.org URLs.
 *
 * Run: npx tsx scripts/apply-image-urls.mjs
 */
import fs from "fs";

const map = JSON.parse(fs.readFileSync("scripts/final-image-map.json", "utf8"));
let content = fs.readFileSync("src/constants/attractions.ts", "utf8");

let replaced = 0;
let skipped = 0;
let alreadySame = 0;

for (const [id, entry] of Object.entries(map)) {
  const oldUrl = entry.oldImage;
  const newUrl = entry.newImage;

  if (!newUrl) {
    console.log(`SKIP [${id}]: no new URL`);
    skipped++;
    continue;
  }

  if (oldUrl === newUrl) {
    alreadySame++;
    continue;
  }

  // Escape for use in regex
  const escapedOld = oldUrl.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

  // Try to find and replace the image URL
  const regex = new RegExp(`(id:\\s*'${id}'[\\s\\S]*?image:\\s*')(${escapedOld})(')`, "g");
  const match = content.match(regex);

  if (match) {
    content = content.replace(regex, `$1${newUrl}$3`);
    replaced++;
  } else {
    // Try simpler approach: just replace the URL directly
    if (content.includes(oldUrl)) {
      content = content.split(oldUrl).join(newUrl);
      replaced++;
    } else {
      console.log(`WARN [${id}]: old URL not found in file`);
      skipped++;
    }
  }
}

fs.writeFileSync("src/constants/attractions.ts", content);
console.log(`\n=== RESULT ===`);
console.log(`Replaced:     ${replaced}`);
console.log(`Already same: ${alreadySame}`);
console.log(`Skipped:      ${skipped}`);
console.log(`Total:        ${Object.keys(map).length}`);
