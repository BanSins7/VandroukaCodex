import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const file = path.join(root, "server", "scripts", "hideCatalogWithoutPhotos.ts");
const text = fs.readFileSync(file, "utf8");
const checks = [
  ["shared predicate", text.includes("BELARUS_TRAVEL_NO_PHOTO_PREDICATE")],
  ["direct UPDATE predicate", text.includes("UPDATE location_catalog lc") && text.includes("WHERE ${BELARUS_TRAVEL_NO_PHOTO_PREDICATE}")],
  ["no JS id array update", !text.includes("ANY($1::text[])")],
  ["remaining verification", text.includes("remaining active published no-photo rows=")],
  ["fails closed", text.includes("Cleanup incomplete:")],
];
let passed = 0;
for (const [name, ok] of checks) {
  console.log(`${ok ? "PASS" : "FAIL"} ${name}`);
  if (ok) passed++;
}
console.log(`${passed}/${checks.length} cleanup v3.2.4 checks passed`);
if (passed !== checks.length) process.exit(1);
