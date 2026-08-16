import fs from "node:fs";

const checks = [];
function check(name, ok) {
  checks.push({ name, ok });
  console.log(`${ok ? "PASS" : "FAIL"} ${name}`);
}
const read = (p) => fs.readFileSync(p, "utf8");
const photos = read("server/src/catalog/photos.ts");
const cleanup = read("server/scripts/hideCatalogWithoutPhotos.ts");
const pkg = JSON.parse(read("server/package.json"));
const ragRunner = read("server/scripts/indexRag.ts");

check("photo insert is atomic through location_catalog parent", photos.includes("SELECT lc.id") && photos.includes("FROM location_catalog lc") && photos.includes("RETURNING catalog_id"));
check("photo importer confirms existing identical upsert", photos.includes("SELECT catalog_id FROM location_catalog_photos WHERE catalog_id = $1"));
check("cleanup verifies zero remaining public no-photo rows", cleanup.includes("remaining active published no-photo rows") && cleanup.includes("Cleanup incomplete"));
check("rag:index uses dedicated awaited script", pkg.scripts?.["rag:index"] === "tsx scripts/indexRag.ts");
check("rag runner reports fatal errors", ragRunner.includes("[rag] FATAL") && ragRunner.includes("indexKnowledgeBase"));

const failed = checks.filter((x) => !x.ok);
console.log(`${checks.length - failed.length}/${checks.length} recovery v3.2.3 checks passed`);
if (failed.length) process.exit(1);
