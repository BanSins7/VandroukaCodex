import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import {
  RAW_BELARUS_ATTRACTIONS_COUNT,
  TOP_BELARUS_ATTRACTIONS,
  TOP_BELARUS_ATTRACTIONS_COUNT,
} from "../src/seeds/attractions.js";

const EXPECTED_CANONICAL_COUNT = 228;

function fail(message: string): never {
  throw new Error(`[catalog validation] ${message}`);
}

const ids = TOP_BELARUS_ATTRACTIONS.map((attraction) => attraction.id);
const duplicateIds = ids.filter((id, index) => ids.indexOf(id) !== index);
if (duplicateIds.length) {
  fail(`Duplicate canonical IDs: ${[...new Set(duplicateIds)].join(", ")}`);
}

if (TOP_BELARUS_ATTRACTIONS_COUNT !== EXPECTED_CANONICAL_COUNT) {
  fail(`Expected ${EXPECTED_CANONICAL_COUNT} canonical POIs, got ${TOP_BELARUS_ATTRACTIONS_COUNT}.`);
}

const attractionsFacade = readFileSync(resolve("src/seeds/attractions.ts"), "utf8");
const legacyBatchImport = /attractionsBatch|top_belarus_attractions_batch_/i.test(attractionsFacade);
if (legacyBatchImport) {
  fail("server/src/seeds/attractions.ts imports legacy batch files.");
}

const sourceBatchCounts = TOP_BELARUS_ATTRACTIONS.reduce<Record<string, number>>((acc, attraction) => {
  const key = String(attraction.sourceBatch ?? "unknown");
  acc[key] = (acc[key] ?? 0) + 1;
  return acc;
}, {});

console.log(
  JSON.stringify(
    {
      ok: true,
      rawAvailableInSnapshot: false,
      rawCountFromFacade: RAW_BELARUS_ATTRACTIONS_COUNT,
      canonicalCount: TOP_BELARUS_ATTRACTIONS_COUNT,
      duplicateCanonicalIds: [],
      legacyBatchImport: false,
      sourceBatchCounts,
      note:
        "attractions.full.ts is already canonical/deduplicated; original 208 raw Batch 01-14 records are not present in supplied file. Batch 15 adds 23 country-complex POIs.",
    },
    null,
    2,
  ),
);
