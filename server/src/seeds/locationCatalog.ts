import { query } from "../db.js";
import { normalizeCatalogCategory } from "../catalog/contracts.js";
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
  return normalizeCatalogCategory(attraction.category);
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
    attraction.bestSeason ? `Лучший сезон: ${attraction.bestSeason}.` : "",
  ]
    .filter(Boolean)
    .join(" ");

  return details.slice(0, 2000);
}

function estimatedDurationMinutes(value: string): number | null {
  const normalized = value.toLowerCase().replace(",", ".");
  const range = normalized.match(/(\d+(?:\.\d+)?)\s*[-–]\s*(\d+(?:\.\d+)?)\s*(час|мин)/);
  const single = normalized.match(/(\d+(?:\.\d+)?)\s*(час|мин|день|дня)/);
  const match = range ?? single;
  if (!match) return null;
  const amount = range ? (Number(match[1]) + Number(match[2])) / 2 : Number(match[1]);
  const unit = match[range ? 3 : 2] ?? "";
  if (!Number.isFinite(amount) || amount <= 0) return null;
  if (unit.startsWith("мин")) return Math.round(amount);
  if (unit.startsWith("д")) return Math.round(amount * 8 * 60);
  return Math.round(amount * 60);
}

function verifiedTimestamp(value: string | undefined): string | null {
  if (!value) return null;
  const timestamp = new Date(value);
  return Number.isNaN(timestamp.getTime()) ? null : timestamp.toISOString();
}

function toRow(attraction: Attraction) {
  const [lat, lng] = attraction.coordinates;
  const verifiedAt = verifiedTimestamp(attraction.lastVerifiedAt);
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
    descriptionRu: buildDescription(attraction),
    descriptionEn: attraction.descriptionEn,
    descriptionBe: buildDescription(attraction),
    descriptionZh: buildDescription(attraction),
    localeFallbacks: ["be", "zh"],
    sourceReference: `canonical-seed:batch-${attraction.sourceBatch ?? "unknown"}:index-${attraction.sourceIndex ?? attraction.id}`,
    sourceVerifiedAt: verifiedAt,
    lastVerifiedAt: verifiedAt,
    durationMinutes: estimatedDurationMinutes(attraction.estimatedTime),
    photoSourceUrl: attraction.sourceImageUrl ?? null,
    photoAttribution: [attraction.imageTitle, attraction.imageSource].filter(Boolean).join(" — ") || null,
    entryFeeSourceReference: attraction.entryFee == null
      ? null
      : `canonical-seed:batch-${attraction.sourceBatch ?? "unknown"}:index-${attraction.sourceIndex ?? attraction.id}`,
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
         name_ru, name_en, name_be, name_zh,
         content_status, source_reference, source_verified_at, last_verified_at,
         geocoding_source, description_ru, description_en, description_be, description_zh,
         locale_fallbacks, duration_minutes, duration_source, duration_verified_at,
         photo_source_url, photo_attribution, photo_approved, rag_status,
         entry_fee_source_reference
       ) VALUES (
         $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,true,
         $13,$14,$15,$16,$17,$18,$19,$20,$21,$22,
         'published',$23,$24,$25,'canonical-editorial-snapshot',$26,$27,$28,$29,
         $30::text[],$31,'canonical-editorial-snapshot',$32,$33,$34,false,'pending',$35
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
         is_active = CASE
           WHEN location_catalog.moderated_at IS NOT NULL THEN location_catalog.is_active
           ELSE true
         END,
         city = EXCLUDED.city,
         region = EXCLUDED.region,
         source_category = EXCLUDED.source_category,
         entry_fee = EXCLUDED.entry_fee,
         working_hours = EXCLUDED.working_hours,
         best_season = EXCLUDED.best_season,
         name_ru = EXCLUDED.name_ru,
         name_en = EXCLUDED.name_en,
         name_be = EXCLUDED.name_be,
         name_zh = EXCLUDED.name_zh,
         content_status = CASE
           WHEN location_catalog.moderated_at IS NOT NULL THEN location_catalog.content_status
           ELSE 'published'
         END,
         source_reference = EXCLUDED.source_reference,
         source_verified_at = EXCLUDED.source_verified_at,
         last_verified_at = EXCLUDED.last_verified_at,
         geocoding_source = EXCLUDED.geocoding_source,
         description_ru = EXCLUDED.description_ru,
         description_en = EXCLUDED.description_en,
         description_be = EXCLUDED.description_be,
         description_zh = EXCLUDED.description_zh,
         locale_fallbacks = EXCLUDED.locale_fallbacks,
         duration_minutes = EXCLUDED.duration_minutes,
         duration_source = EXCLUDED.duration_source,
         duration_verified_at = EXCLUDED.duration_verified_at,
         photo_source_url = CASE
           WHEN location_catalog.photo_approved THEN location_catalog.photo_source_url
           ELSE EXCLUDED.photo_source_url
         END,
         photo_attribution = CASE
           WHEN location_catalog.photo_approved THEN location_catalog.photo_attribution
           ELSE EXCLUDED.photo_attribution
         END,
         rag_status = CASE
           WHEN ROW(
             location_catalog.name, location_catalog.description, location_catalog.category,
             location_catalog.lat, location_catalog.lng, location_catalog.entry_fee,
             location_catalog.working_hours, location_catalog.duration,
             location_catalog.source_reference, location_catalog.last_verified_at
           ) IS DISTINCT FROM ROW(
             EXCLUDED.name, EXCLUDED.description, EXCLUDED.category,
             EXCLUDED.lat, EXCLUDED.lng, EXCLUDED.entry_fee,
             EXCLUDED.working_hours, EXCLUDED.duration,
             EXCLUDED.source_reference, EXCLUDED.last_verified_at
           ) THEN 'pending'
           ELSE location_catalog.rag_status
         END,
         rag_indexed_at = CASE
           WHEN ROW(
             location_catalog.name, location_catalog.description, location_catalog.category,
             location_catalog.lat, location_catalog.lng, location_catalog.entry_fee,
             location_catalog.working_hours, location_catalog.duration,
             location_catalog.source_reference, location_catalog.last_verified_at
           ) IS DISTINCT FROM ROW(
             EXCLUDED.name, EXCLUDED.description, EXCLUDED.category,
             EXCLUDED.lat, EXCLUDED.lng, EXCLUDED.entry_fee,
             EXCLUDED.working_hours, EXCLUDED.duration,
             EXCLUDED.source_reference, EXCLUDED.last_verified_at
           ) THEN NULL
           ELSE location_catalog.rag_indexed_at
         END,
         entry_fee_source_reference = EXCLUDED.entry_fee_source_reference
       WHERE location_catalog.source_url IS NULL OR btrim(location_catalog.source_url) = ''`,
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
        row.sourceReference,
        row.sourceVerifiedAt,
        row.lastVerifiedAt,
        row.descriptionRu,
        row.descriptionEn,
        row.descriptionBe,
        row.descriptionZh,
        row.localeFallbacks,
        row.durationMinutes,
        row.sourceVerifiedAt,
        row.photoSourceUrl,
        row.photoAttribution,
        row.entryFeeSourceReference,
      ]
    );
    upserted += 1;
  }

  // The seed file has Russian and English only. The other translations exist
  // for the places that were also in the first route planner.
  await query(
    `UPDATE location_catalog lc
     SET name_be = COALESCE(legacy.names->>'be', lc.name_be),
         name_zh = COALESCE(legacy.names->>'zh', lc.name_zh),
         description_be = CASE WHEN lc.description_ru = legacy.descriptions->>'ru'
           THEN legacy.descriptions->>'be' ELSE lc.description_be END,
         description_zh = CASE WHEN lc.description_ru = legacy.descriptions->>'ru'
           THEN legacy.descriptions->>'zh' ELSE lc.description_zh END
     FROM legacy_attractions legacy
     WHERE legacy.id = lc.id
       AND lc.id = ANY($1::text[])
       AND lc.name_ru = legacy.names->>'ru'
       AND lc.name_be = lc.name_ru
       AND lc.name_zh = lc.name_ru`,
    [rows.map((row) => row.id)]
  );

  const activeIds = TOP_BELARUS_ATTRACTIONS.map((a) => a.id);

  // Only retire the explicitly known demo slugs. Unrelated/admin-created rows are preserved.
  await query(
    `UPDATE location_catalog SET is_active = false
     WHERE id = ANY($1::text[]) AND NOT (id = ANY($2::text[]))`,
    [[...LEGACY_DEMO_IDS], activeIds]
  );

  console.log(`[seed] location catalog: ${upserted} attractions upserted, ${activeIds.length} active`);
}
