import { query } from "../db.js";
import { TOP_BELARUS_ATTRACTIONS, type Attraction } from "./attractions.js";

const LEGACY_DEMO_IDS = [
  "mir-castle",
  "nesvizh-palace",
  "national-library",
  "braslav-lakes",
  "brest-fortress",
  "zybitskaya",
  "gorky-park",
  "kamyanitsa",
];

/** IDs used by demo/default route seeds — mapped to verified catalog slugs. */
export const CANONICAL_LOCATION_IDS = {
  mirCastle: "mir-castle-mir-grodnenskaya-oblast",
  nesvizhCastle: "nesvizh-palace-and-park-ensemble-nesvizh-minskaya-oblast",
  nationalArtMuseum: "national-art-museum-minsk-minsk-city",
} as const;

function mapCategory(attraction: Attraction): string {
  if (attraction.appGroup) return attraction.appGroup;

  const category = attraction.category;
  if (category === "nature") return "nature";
  if (
    category === "restaurant" ||
    category === "cafe" ||
    category === "market" ||
    category === "food-workshop" ||
    category === "food-production-tour" ||
    category === "beverage-museum" ||
    category === "beverage-production-tour" ||
    category === "farm-tasting"
  ) {
    return "food";
  }
  if (
    category === "zoo" ||
    category === "circus" ||
    category === "children-railway" ||
    category === "water-park" ||
    category === "interactive-museum" ||
    category === "karting" ||
    category === "active-recreation" ||
    category === "theatre"
  ) {
    return "entertainment";
  }
  return "culture";
}

function formatPrice(entryFee: number | null): string {
  if (entryFee === null) return "Уточнять";
  if (entryFee === 0) return "Бесплатно";
  return `${entryFee} BYN`;
}

function catalogNameKey(id: string): string {
  return `catalog.${id}.name`;
}

function catalogDescriptionKey(id: string): string {
  return `catalog.${id}.description`;
}

function buildDescription(attraction: Attraction): string {
  const base = attraction.description
    .replace(/\s*Verified Belarus place from PLACES_400_VERIFIED\.md\.?\s*/gi, "")
    .trim();

  const details = [
    base || `${attraction.name}, ${attraction.city}, ${attraction.region}.`,
    attraction.city ? `Город: ${attraction.city}.` : "",
    attraction.region ? `Область: ${attraction.region}.` : "",
    attraction.workingHours ? `Часы работы: ${attraction.workingHours}.` : "",
    attraction.bestSeason ? `Лучший сезон: ${attraction.bestSeason}.` : "",
  ]
    .filter(Boolean)
    .join(" ");

  return details.slice(0, 2000);
}

function toRow(attraction: Attraction) {
  const [lat, lng] = attraction.coordinates;
  return {
    id: attraction.id,
    nameKey: catalogNameKey(attraction.id),
    name: attraction.name,
    descriptionKey: catalogDescriptionKey(attraction.id),
    description: buildDescription(attraction),
    category: mapCategory(attraction),
    rating: attraction.rating,
    price: formatPrice(attraction.entryFee),
    duration: attraction.estimatedTime,
    image: attraction.image,
    lat,
    lng,
    city: attraction.city,
    region: attraction.region,
    sourceCategory: attraction.category,
    entryFee: attraction.entryFee,
    workingHours: attraction.workingHours ?? null,
    bestSeason: attraction.bestSeason ?? null,
    nameRu: attraction.name,
    nameEn: attraction.nameEn,
    nameBe: attraction.name,
    nameZh: attraction.name,
  };
}

export async function seedLocationCatalog(): Promise<void> {
  const rows = TOP_BELARUS_ATTRACTIONS.map(toRow);
  let upserted = 0;

  for (const row of rows) {
    await query(
      `INSERT INTO location_catalog (
         id, name_key, name, description_key, description, category, rating,
         price, duration, image, lat, lng, is_active,
         city, region, source_category, entry_fee, working_hours, best_season,
         name_ru, name_en, name_be, name_zh
       ) VALUES (
         $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,true,
         $13,$14,$15,$16,$17,$18,$19,$20,$21,$22
       )
       ON CONFLICT (id) DO UPDATE SET
         name_key = EXCLUDED.name_key,
         name = EXCLUDED.name,
         description_key = EXCLUDED.description_key,
         description = EXCLUDED.description,
         category = EXCLUDED.category,
         rating = EXCLUDED.rating,
         price = EXCLUDED.price,
         duration = EXCLUDED.duration,
         image = EXCLUDED.image,
         lat = EXCLUDED.lat,
         lng = EXCLUDED.lng,
         is_active = true,
         city = EXCLUDED.city,
         region = EXCLUDED.region,
         source_category = EXCLUDED.source_category,
         entry_fee = EXCLUDED.entry_fee,
         working_hours = EXCLUDED.working_hours,
         best_season = EXCLUDED.best_season,
         name_ru = EXCLUDED.name_ru,
         name_en = EXCLUDED.name_en,
         name_be = EXCLUDED.name_be,
         name_zh = EXCLUDED.name_zh`,
      [
        row.id,
        row.nameKey,
        row.name,
        row.descriptionKey,
        row.description,
        row.category,
        row.rating,
        row.price,
        row.duration,
        row.image,
        row.lat,
        row.lng,
        row.city,
        row.region,
        row.sourceCategory,
        row.entryFee,
        row.workingHours,
        row.bestSeason,
        row.nameRu,
        row.nameEn,
        row.nameBe,
        row.nameZh,
      ]
    );
    upserted += 1;
  }

  const activeIds = TOP_BELARUS_ATTRACTIONS.map((a) => a.id);

  // Deactivate legacy demo slugs and any catalog entries not in the current batch.
  await query(
    `UPDATE location_catalog SET is_active = false
     WHERE id = ANY($1::text[]) OR NOT (id = ANY($2::text[]))`,
    [[...LEGACY_DEMO_IDS], activeIds]
  );

  console.log(`[seed] location catalog: ${upserted} attractions upserted, ${activeIds.length} active`);
}
