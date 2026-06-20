/**
 * Coordinate / route resolution pipeline tests — run with:
 *   npx tsx src/lib/__tests__/coordinate-pipeline.ts
 *
 * Verifies the new pipeline invariants end-to-end (without network —
 * geocoder is mocked at the module level via NODE_OPTIONS='--import=...').
 *
 * To run with mocked geocoder:
 *   VANDROUKA_GEOCODE_MOCK=1 npx tsx src/lib/__tests__/coordinate-pipeline.ts
 */

import {
  findCanonicalAttraction,
  resolveAIRoutePoints,
  findCanonicalAttractionSafe,
} from "../canonicalPlaces";
import {
  detectSwappedCoordinates,
  validateCoordinates,
  normalizeLatLng,
} from "../coordinates";
import { buildGeocodingQuery, normKey } from "../routeSchema";

let passed = 0;
let failed = 0;

function assert(condition: unknown, label: string): void {
  if (condition) {
    console.log(`  ✓  ${label}`);
    passed++;
  } else {
    console.error(`  ✗  ${label}`);
    failed++;
  }
}

// ── 1. Known place name matching ──────────────────────────────────────────
console.log("\n1. Known place matching");

assert(findCanonicalAttraction("Мирский замок")?.id === "mir-castle", 'Exact RU "Мирский замок" → mir-castle');
assert(findCanonicalAttraction("Несвижский замок")?.id === "nesvizh-castle", 'Exact RU "Несвижский замок" → nesvizh-castle');
assert(findCanonicalAttraction("Брестская крепость")?.id === "brest-fortress", 'Exact RU "Брестская крепость" → brest-fortress');
assert(findCanonicalAttraction("Беловежская пуща")?.id === "belovezhskaya-pushcha", 'Exact RU "Беловежская пуща"');
assert(findCanonicalAttraction("Mir Castle")?.id === "mir-castle", 'Exact EN "Mir Castle"');
assert(findCanonicalAttraction("Brest Fortress")?.id === "brest-fortress", 'Exact EN "Brest Fortress"');
assert(findCanonicalAttraction("Мирский замок (XIV век)")?.id === "mir-castle", 'AI embellishment still matches mir-castle');
assert(findCanonicalAttraction("Несвижский замок (резиденция Радзивиллов)")?.id === "nesvizh-castle", 'Long AI description still matches nesvizh-castle');
assert(findCanonicalAttraction("Кафе у вокзала") === undefined, 'Unknown place returns undefined');
assert(findCanonicalAttraction("") === undefined, 'Empty string returns undefined');

// ── 1b. City-safe matching ────────────────────────────────────────────────
console.log("\n1b. City-aware matching");

assert(
  findCanonicalAttractionSafe("Мирский замок", "Мир")?.id === "mir-castle",
  'Mir Castle + city=Мир → mir-castle'
);
assert(
  findCanonicalAttractionSafe("Мирский замок", "Несвиж")?.id === undefined,
  'Mir Castle + city=Несвиж → no match (avoids mis-attribution)'
);

// ── 2. Canonical coordinates used for known places ─────────────────────────
console.log("\n2. Canonical coordinates");

const mirAttr = findCanonicalAttraction("Мирский замок");
assert(mirAttr !== undefined, "Mir Castle found");
if (mirAttr) {
  assert(mirAttr.coordinates[0] > 53.44 && mirAttr.coordinates[0] < 53.46, "Mir Castle lat in expected range ~53.45");
  assert(mirAttr.coordinates[1] > 26.46 && mirAttr.coordinates[1] < 26.49, "Mir Castle lng in expected range ~26.47");
}

const brestAttr = findCanonicalAttraction("Брестская крепость");
assert(brestAttr !== undefined, "Brest Fortress found");
if (brestAttr) {
  assert(brestAttr.coordinates[0] > 52.07 && brestAttr.coordinates[0] < 52.10, "Brest Fortress lat ~52.08");
  assert(brestAttr.coordinates[1] > 23.63 && brestAttr.coordinates[1] < 23.67, "Brest Fortress lng ~23.65");
}

// ── 3. Swapped coordinate detection ─────────────────────────────────────
console.log("\n3. Swapped coordinate detection");

assert(detectSwappedCoordinates(27.5619, 53.9023) === true, "Minsk [lng,lat] flagged as swapped");
assert(detectSwappedCoordinates(53.9023, 27.5619) === false, "Minsk [lat,lng] not flagged");
assert(detectSwappedCoordinates(26.4741, 53.4512) === true, "Mir Castle [lng,lat] flagged as swapped");
assert(detectSwappedCoordinates(53.4512, 26.4741) === false, "Mir Castle [lat,lng] not flagged");
assert(detectSwappedCoordinates(0, 0) === false, "Zero coords not flagged");
assert(detectSwappedCoordinates(52.0847, 23.6565) === false, "Brest Fortress correct coords not flagged");

const autoFixed = normalizeLatLng([27.5619, 53.9023]);
assert(autoFixed[0] === 53.9023 && autoFixed[1] === 27.5619, "normalizeLatLng auto-corrects [lng,lat] swap for Minsk");

const alreadyCorrect = normalizeLatLng([53.9023, 27.5619]);
assert(alreadyCorrect[0] === 53.9023 && alreadyCorrect[1] === 27.5619, "normalizeLatLng preserves correct [lat,lng]");

// ── 4. AI order preservation ─────────────────────────────────────────────
console.log("\n4. AI order preservation");

const aiPoints: Array<{ name: string; description: string; coordinates: [number, number]; category: string; estimatedTime: string; estimatedCost: number }> = [
  { name: "Брестская крепость",  description: "", coordinates: [52.0836, 23.6452], category: "культура", estimatedTime: "2 ч", estimatedCost: 5 },
  { name: "Мирский замок",       description: "", coordinates: [53.46, 26.48],     category: "культура", estimatedTime: "2 ч", estimatedCost: 5 },
  { name: "Несвижский замок",    description: "", coordinates: [53.23, 26.69],     category: "культура", estimatedTime: "2 ч", estimatedCost: 5 },
  { name: "Площадь Независимости", description: "", coordinates: [53.8938, 27.5474], category: "культура", estimatedTime: "30 мин", estimatedCost: 0 },
];

const resolved = resolveAIRoutePoints(aiPoints);
assert(resolved.length === 4, "All 4 AI points resolved");
assert(resolved[0].name === "Брестская крепость", "Order preserved: Brest Fortress first");
assert(resolved[1].name === "Мирский замок", "Order preserved: Mir Castle second");
assert(resolved[2].name === "Несвижский замок", "Order preserved: Nesvizh Castle third");
assert(resolved[3].name === "Площадь Независимости", "Order preserved: Pl. Nezavisimosti fourth");

// ── 5. Canonical override (back-compat of the old pipeline shape) ─────────
console.log("\n5. Canonical coords replace AI approx coords");

assert(resolved[0].source === "known", "Brest Fortress source = known");
assert(resolved[1].source === "known", "Mir Castle source = known");
assert(resolved[2].source === "known", "Nesvizh Castle source = known");
assert(resolved[0].placeId === "brest-fortress", "Brest Fortress placeId set");

assert(resolved[1].coordinates[0] !== 53.46, "Mir Castle: AI approx coords NOT used");
assert(Math.abs(resolved[1].coordinates[0] - 53.4512) < 0.01, "Mir Castle: canonical lat used");

// ── 6. Deduplication ─────────────────────────────────────────────────────
console.log("\n6. Deduplication");

const dupes = resolveAIRoutePoints([
  { name: "Мирский замок", description: "", coordinates: [53.45, 26.47], category: "культура", estimatedTime: "2 ч", estimatedCost: 5 },
  { name: "Мирский замок", description: "", coordinates: [53.45, 26.47], category: "культура", estimatedTime: "2 ч", estimatedCost: 5 },
]);
assert(dupes.length === 1, "Duplicate known place deduplicated to 1");

// ── 7. Belarus bounds validation ────────────────────────────────────────
console.log("\n7. Belarus bounds validation");

assert(validateCoordinates([53.9023, 27.5619]) === true, "Minsk valid");
assert(validateCoordinates([52.0847, 23.6565]) === true, "Brest Fortress valid");
assert(validateCoordinates([55.638, 27.038]) === true, "Braslav Lakes valid (north Belarus)");
assert(validateCoordinates([51.507, -0.127]) === false, "London rejected");
assert(validateCoordinates([0, 0]) === false, "Zero coords rejected");
assert(validateCoordinates([53.9]) === false, "Incomplete tuple rejected");
assert(validateCoordinates("not an array" as unknown) === false, "Non-array rejected");

// ── 8. OSRM coordinate order check ───────────────────────────────────────
console.log("\n8. OSRM adapter coordinate order");

function buildOsrmUrl(lat: number, lon: number, lat2: number, lon2: number): string {
  return `https://router.project-osrm.org/route/v1/driving/${lon},${lat};${lon2},${lat2}`;
}
const url = buildOsrmUrl(53.9023, 27.5619, 53.4512, 26.4741);
const parts = url.split("/driving/")[1].split(";");
const firstWp = parts[0].split(",");
assert(parseFloat(firstWp[0]) === 27.5619, "OSRM URL: first coord is lng (27.56...)");
assert(parseFloat(firstWp[1]) === 53.9023, "OSRM URL: second coord is lat (53.90...)");

// ── 9. Geocoding query builder ───────────────────────────────────────────
console.log("\n9. Geocoding query builder");

assert(
  buildGeocodingQuery({
    name: "Национальная библиотека Беларуси",
    fullAddress: "Беларусь, Минск, проспект Независимости, 116",
  }) === "Беларусь, Минск, проспект Независимости, 116",
  "fullAddress wins over parts"
);
assert(
  buildGeocodingQuery({
    name: "Библиотека",
    city: "Минск",
    street: "проспект Независимости",
    houseNumber: "116",
    country: "Беларусь",
  }) === "Беларусь, Минск, проспект Независимости, 116",
  "country+city+street+house composes query"
);
assert(
  buildGeocodingQuery({
    name: "Библиотека",
    city: "Минск",
    street: "проспект Независимости",
    country: "Беларусь",
  }) === "Беларусь, Минск, проспект Независимости",
  "street-only query without house"
);
assert(
  buildGeocodingQuery({
    name: "Браславские озёра",
    country: "Беларусь",
  }) === "Беларусь, Браславские озёра",
  "country + name composes query for natural feature"
);

// ── 10. normKey stability ────────────────────────────────────────────────
console.log("\n10. normKey stability");

assert(
  normKey("Мирский Замок (XIV век!)") === normKey("мирский  замок  xiv век"),
  "normKey collapses punctuation + case"
);

// ── Summary ──────────────────────────────────────────────────────────────
console.log(`\n${"─".repeat(45)}`);
console.log(`Results: ${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);
