/**
 * One-shot seed script — imports TOP_BELARUS_ATTRACTIONS from constants
 * into the Payload "attractions" collection.
 *
 * Run once: npx tsx scripts/seed-attractions.ts
 */

import "dotenv/config";
import { getPayload } from "payload";
import config from "../src/payload/payload.config";
import { TOP_BELARUS_ATTRACTIONS } from "../src/constants/attractions";

async function seed() {
  const payload = await getPayload({ config });

  let inserted = 0;
  let skipped = 0;

  for (const a of TOP_BELARUS_ATTRACTIONS) {
    const existing = await payload.find({
      collection: "attractions",
      where: { name: { equals: a.name } },
      limit: 1,
      overrideAccess: true,
    });

    if (existing.totalDocs > 0) {
      skipped++;
      continue;
    }

    await payload.create({
      collection: "attractions",
      data: {
        name: a.name,
        nameEn: a.nameEn,
        description: a.description,
        descriptionEn: a.descriptionEn,
        lat: a.coordinates[0],
        lon: a.coordinates[1],
        category: a.category,
        city: a.city,
        region: a.region,
        rating: a.rating,
        estimatedTime: a.estimatedTime,
        entryFee: typeof a.entryFee === "number" ? a.entryFee : 0,
        image: a.image ?? "",
        workingHours: a.workingHours ?? "",
        bestSeason: a.bestSeason ?? "",
      },
      overrideAccess: true,
    });
    inserted++;
  }

  console.log(`[seed-attractions] inserted=${inserted} skipped=${skipped}`);
  process.exit(0);
}

seed().catch((err) => {
  console.error("[seed-attractions] Error:", err);
  process.exit(1);
});
