import "../src/env.js";
import fs from "node:fs/promises";
import path from "node:path";
import { pool, query, queryOne } from "../src/db.js";
import { importCatalogPhotoFromWebp } from "../src/catalog/photos.js";
import { stableBelarusTravelId, type BelarusTravelCard } from "../src/catalog/belarusTravel.js";

type SnapshotStatus = "ready" | "needs-geocode" | "lodging" | "failed";
type SnapshotItem = {
  url: string;
  id?: string;
  status: SnapshotStatus;
  reason?: string;
  card?: BelarusTravelCard;
  localPhoto?: string | null;
  photoError?: string | null;
};

type SnapshotFile = {
  generatedAt: string;
  source: string;
  reuseNoticeFound: boolean;
  discovered: number;
  quality?: {
    attractions?: number;
    readyAttractions?: number;
    coveragePercent?: number;
    minCoveragePercent?: number;
    qualityGatePassed?: boolean;
    photoCandidates?: number;
    photoDownloaded?: number;
    photoFailed?: number;
    photoSuccessPercent?: number;
  };
  results: SnapshotItem[];
};

type ExistingRow = {
  id: string;
  name: string;
  name_ru: string | null;
  city: string | null;
  lat: string;
  lng: string;
  source_url: string | null;
  moderated_at: Date | string | null;
};

type Args = {
  input: string;
  minCoveragePercent: number;
  dryRun: boolean;
  requirePhoto: boolean;
};

function argValue(argv: string[], name: string): string | undefined {
  return argv.find((arg) => arg.startsWith(`${name}=`))?.slice(name.length + 1);
}

function parseArgs(argv: string[]): Args {
  return {
    input: path.resolve(process.cwd(), argValue(argv, "--input") ?? ".cache/belarus-travel-snapshot/places.json"),
    minCoveragePercent: Math.max(0, Math.min(100, Number(argValue(argv, "--min-coverage") ?? 75))),
    dryRun: argv.includes("--dry-run"),
    requirePhoto: argv.includes("--require-photo"),
  };
}

function normalize(value: string | null | undefined): string {
  return String(value ?? "")
    .toLowerCase()
    .replace(/[«»„“”"'’`]/g, "")
    .replace(/ё/g, "е")
    .replace(/[^a-zа-я0-9]+/gi, " ")
    .trim();
}

function distanceKm(aLat: number, aLng: number, bLat: number, bLng: number): number {
  const rad = (value: number) => value * Math.PI / 180;
  const dLat = rad(bLat - aLat);
  const dLng = rad(bLng - aLng);
  const x = Math.sin(dLat / 2) ** 2 + Math.cos(rad(aLat)) * Math.cos(rad(bLat)) * Math.sin(dLng / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(x), Math.sqrt(1 - x));
}

async function findExisting(card: BelarusTravelCard): Promise<ExistingRow | null> {
  const rows = await query<ExistingRow>(
    `SELECT id, name, name_ru, city, lat::text, lng::text, source_url, moderated_at
     FROM location_catalog
     WHERE rtrim(COALESCE(source_url, ''), '/') = rtrim($1, '/')
        OR lower(name) = lower($2)
        OR lower(COALESCE(name_ru, '')) = lower($2)
        OR ($3 <> '' AND lower(COALESCE(city, '')) = lower($3))
     ORDER BY CASE WHEN rtrim(COALESCE(source_url, ''), '/') = rtrim($1, '/') THEN 0 ELSE 1 END, id ASC
     LIMIT 500`,
    [card.sourceUrl, card.title, card.city ?? ""],
  );
  const normalizedSource = card.sourceUrl.replace(/\/$/, "");
  const sourceMatch = rows.find((row) => row.source_url?.replace(/\/$/, "") === normalizedSource);
  if (sourceMatch) return sourceMatch;

  const title = normalize(card.title);
  const candidates = rows.filter((row) => normalize(row.name_ru || row.name) === title);
  for (const row of candidates) {
    if (card.city && row.city && normalize(card.city) === normalize(row.city)) return row;
    if (card.latitude != null && card.longitude != null) {
      const lat = Number(row.lat);
      const lng = Number(row.lng);
      if (Number.isFinite(lat) && Number.isFinite(lng) && distanceKm(card.latitude, card.longitude, lat, lng) <= 3) return row;
    }
  }
  if (candidates.length === 1 && !card.city && !candidates[0]!.city && card.latitude == null && card.longitude == null) return candidates[0]!;
  return null;
}

function legacyPrice(card: BelarusTravelCard): string {
  if (card.entryFee === 0) return "Бесплатно";
  if (card.entryFee != null) return `${card.entryFee} BYN`;
  return "Стоимость уточняйте";
}

async function insertCard(id: string, card: BelarusTravelCard, photoRightsApproved: boolean): Promise<void> {
  const verifiedAt = new Date(card.fetchedAt);
  const staleAfter = new Date(verifiedAt.getTime() + 30 * 24 * 60 * 60 * 1000);
  await query(
    `INSERT INTO location_catalog (
       id, name_key, name, description_key, description, category, rating,
       price_key, price, duration_key, duration, image, lat, lng, is_active,
       city, region, source_category, entry_fee, working_hours, best_season,
       name_ru, name_en, name_be, name_zh,
       content_status, source_url, source_reference, source_fetched_at, source_verified_at,
       last_verified_at, stale_after, address, geocoding_source,
       description_ru, locale_fallbacks,
       entry_fee_source_url, entry_fee_source_reference, entry_fee_verified_at,
       working_hours_source_url, working_hours_source_reference, working_hours_verified_at,
       duration_minutes, duration_source, duration_verified_at,
       photo_source_url, photo_attribution, photo_license_code, photo_license_url,
       photo_verified_at, photo_approved, rag_status,
       price_details, contact_website, contact_email, contact_phone, source_tags
     ) VALUES (
       $1, $2, $3, $4, $5, $6, NULL,
       NULL, $7, NULL, $28, $8, $9, $10, true,
       $11, $12, $13, $14, $15, NULL,
       $3, NULL, NULL, NULL,
       'published', $16, $17, $18::timestamptz, $18::timestamptz,
       $18::timestamptz, $19::timestamptz, $20, $21,
       $5, ARRAY['en','be','zh']::text[],
       CASE WHEN $14::numeric IS NULL THEN NULL ELSE $16 END, CASE WHEN $14::numeric IS NULL THEN NULL ELSE $17 END, CASE WHEN $14::numeric IS NULL THEN NULL ELSE $18::timestamptz END,
       CASE WHEN $15::text IS NULL THEN NULL ELSE $16 END, CASE WHEN $15::text IS NULL THEN NULL ELSE $17 END, CASE WHEN $15::text IS NULL THEN NULL ELSE $18::timestamptz END,
       $29, CASE WHEN $29::int IS NULL THEN NULL ELSE 'belarus.travel' END, CASE WHEN $29::int IS NULL THEN NULL ELSE $18::timestamptz END,
       CASE WHEN $22::boolean THEN $8 ELSE NULL END, CASE WHEN $22::boolean THEN 'Belarus.travel' ELSE NULL END,
       CASE WHEN $22::boolean THEN 'proprietary-approved' ELSE NULL END, NULL,
       CASE WHEN $22::boolean THEN $18::timestamptz ELSE NULL END, $22, 'pending',
       $23, $24, $25, $26, $27::text[]
     )`,
    [
      id, `catalog.${id}.name`, card.title, `catalog.${id}.description`, card.description, card.category,
      legacyPrice(card), card.imageUrl ?? "", card.latitude, card.longitude, card.city, card.region,
      card.sourceCategory, card.entryFee, card.workingHours, card.sourceUrl, `belarus.travel:${card.slug}`,
      verifiedAt, staleAfter, card.address, card.geocodingSource, photoRightsApproved, card.priceDetails,
      card.contactWebsite, card.contactEmail, card.contactPhone, card.sourceTags,
      card.durationDetails ?? (card.durationMinutes != null ? `${card.durationMinutes} мин.` : ""), card.durationMinutes,
    ],
  );
}

async function updateCard(existing: ExistingRow, card: BelarusTravelCard, photoRightsApproved: boolean): Promise<"updated" | "preserved-moderated"> {
  const verifiedAt = new Date(card.fetchedAt);
  const staleAfter = new Date(verifiedAt.getTime() + 30 * 24 * 60 * 60 * 1000);
  if (existing.moderated_at) {
    await query(
      `UPDATE location_catalog SET
         source_url = COALESCE(source_url, $2), source_reference = COALESCE(source_reference, $3),
         source_fetched_at = $4::timestamptz, source_verified_at = $4::timestamptz, last_verified_at = $4::timestamptz, stale_after = $5::timestamptz,
         source_tags = CASE WHEN cardinality(source_tags) = 0 THEN $6::text[] ELSE source_tags END,
         contact_website = COALESCE(contact_website, $7), contact_email = COALESCE(contact_email, $8),
         contact_phone = COALESCE(contact_phone, $9), price_details = COALESCE(price_details, $10), rag_status = 'pending'
       WHERE id = $1`,
      [existing.id, card.sourceUrl, `belarus.travel:${card.slug}`, verifiedAt, staleAfter, card.sourceTags, card.contactWebsite, card.contactEmail, card.contactPhone, card.priceDetails],
    );
    return "preserved-moderated";
  }

  await query(
    `UPDATE location_catalog SET
       name = $2, name_ru = $2, description = $3, description_ru = $3,
       category = $4, source_category = $5, city = $6, region = $7, address = $8,
       lat = $9, lng = $10, geocoding_source = $11,
       price = $12, entry_fee = $13, working_hours = $14,
       source_url = $15, source_reference = $16, source_fetched_at = $17::timestamptz, source_verified_at = $17::timestamptz,
       last_verified_at = $17::timestamptz, stale_after = $18::timestamptz, content_status = 'published', is_active = true,
       entry_fee_source_url = CASE WHEN $13::numeric IS NULL THEN NULL ELSE $15 END,
       entry_fee_source_reference = CASE WHEN $13::numeric IS NULL THEN NULL ELSE $16 END,
       entry_fee_verified_at = CASE WHEN $13::numeric IS NULL THEN NULL ELSE $17::timestamptz END,
       working_hours_source_url = CASE WHEN $14::text IS NULL THEN NULL ELSE $15 END,
       working_hours_source_reference = CASE WHEN $14::text IS NULL THEN NULL ELSE $16 END,
       working_hours_verified_at = CASE WHEN $14::text IS NULL THEN NULL ELSE $17::timestamptz END,
       image = CASE WHEN $20::boolean THEN COALESCE($19, '') ELSE image END,
       photo_source_url = CASE WHEN $20::boolean THEN $19 ELSE photo_source_url END,
       photo_attribution = CASE WHEN $20::boolean THEN 'Belarus.travel' ELSE photo_attribution END,
       photo_license_code = CASE WHEN $20::boolean THEN 'proprietary-approved' ELSE photo_license_code END,
       photo_license_url = CASE WHEN $20::boolean THEN NULL ELSE photo_license_url END,
       photo_verified_at = CASE WHEN $20::boolean THEN $17::timestamptz ELSE photo_verified_at END,
       photo_approved = CASE WHEN $20::boolean THEN true ELSE photo_approved END,
       price_details = $21, contact_website = $22, contact_email = $23, contact_phone = $24,
       source_tags = $25::text[], locale_fallbacks = ARRAY['en','be','zh']::text[],
       duration = CASE WHEN $27::int IS NULL THEN duration ELSE $26 END,
       duration_minutes = CASE WHEN $27::int IS NULL THEN duration_minutes ELSE $27 END,
       duration_source = CASE WHEN $27::int IS NULL THEN duration_source ELSE 'belarus.travel' END,
       duration_verified_at = CASE WHEN $27::int IS NULL THEN duration_verified_at ELSE $17::timestamptz END,
       rag_status = 'pending'
     WHERE id = $1`,
    [
      existing.id, card.title, card.description, card.category, card.sourceCategory, card.city, card.region,
      card.address, card.latitude, card.longitude, card.geocodingSource, legacyPrice(card), card.entryFee,
      card.workingHours, card.sourceUrl, `belarus.travel:${card.slug}`, verifiedAt, staleAfter,
      card.imageUrl, photoRightsApproved, card.priceDetails, card.contactWebsite, card.contactEmail, card.contactPhone,
      card.sourceTags, card.durationDetails ?? (card.durationMinutes != null ? `${card.durationMinutes} мин.` : ""), card.durationMinutes,
    ],
  );
  return "updated";
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const raw = await fs.readFile(args.input, "utf8");
  const snapshot = JSON.parse(raw) as SnapshotFile;
  const snapshotDir = path.dirname(args.input);
  const sourceOrigin = new URL(snapshot.source).origin;
  if (sourceOrigin !== "https://ru.belarus.travel") throw new Error(`Unexpected snapshot source: ${snapshot.source}`);
  if (!snapshot.reuseNoticeFound) throw new Error("Snapshot does not contain the verified Belarus.travel reuse notice; refusing to import.");
  if (!Array.isArray(snapshot.results) || snapshot.results.length === 0) throw new Error("Snapshot has no results.");

  const attractionItems = snapshot.results.filter((item) => item.card?.objectKind === "attraction");
  const readyItems = attractionItems.filter((item) => item.status === "ready" && item.card?.latitude != null && item.card?.longitude != null);
  const publishableItems = args.requirePhoto
    ? readyItems.filter((item) => Boolean(item.localPhoto && item.card?.imageUrl && !item.photoError))
    : readyItems;
  const coveragePercent = attractionItems.length ? Math.round((readyItems.length / attractionItems.length) * 1000) / 10 : 0;
  if (coveragePercent < args.minCoveragePercent) {
    throw new Error(`Snapshot coverage ${coveragePercent}% is below required ${args.minCoveragePercent}%; refusing DB import.`);
  }

  console.log(`[snapshot-import] input=${args.input}`);
  console.log(`[snapshot-import] discovered=${snapshot.discovered} attractions=${attractionItems.length} ready=${readyItems.length} publishable=${publishableItems.length} coverage=${coveragePercent}% minCoverage=${args.minCoveragePercent}% requirePhoto=${args.requirePhoto} dryRun=${args.dryRun}`);
  console.log(`[snapshot-import] only ready attractions${args.requirePhoto ? " with a downloaded photo" : ""} are publishable; lodging/needs-geocode/failed${args.requirePhoto ? "/photo-missing" : ""} remain snapshot-only.`);

  const counts: Record<string, number> = {};
  let completed = 0;
  for (const item of publishableItems) {
    const card = item.card!;
    const existing = await findExisting(card);
    const id = existing?.id ?? item.id ?? stableBelarusTravelId(item.url);
    const localPhotoPath = item.localPhoto ? path.resolve(snapshotDir, item.localPhoto) : null;
    const hasSnapshotPhoto = Boolean(localPhotoPath && card.imageUrl);

    if (args.dryRun) {
      counts[existing ? "would-update" : "would-insert"] = (counts[existing ? "would-update" : "would-insert"] ?? 0) + 1;
      if (hasSnapshotPhoto) counts["photo:would-import"] = (counts["photo:would-import"] ?? 0) + 1;
      completed += 1;
      continue;
    }

    let status: "inserted" | "updated" | "preserved-moderated";
    if (existing) status = await updateCard(existing, card, hasSnapshotPhoto);
    else {
      await insertCard(id, card, hasSnapshotPhoto);
      status = "inserted";
    }
    counts[status] = (counts[status] ?? 0) + 1;

    if (hasSnapshotPhoto && status !== "preserved-moderated") {
      try {
        // Re-resolve the persisted parent before touching the FK-backed photo table.
        // This protects imports that dedupe a Belarus.travel card into an existing
        // catalog row with a different stable id.
        const persisted = await findExisting(card);
        const photoCatalogId = persisted?.id ?? id;
        const parent = await queryOne<{ id: string }>(
          `SELECT id FROM location_catalog WHERE id = $1`,
          [photoCatalogId],
        );
        if (!parent) {
          counts["photo:parent-missing"] = (counts["photo:parent-missing"] ?? 0) + 1;
          console.warn(`[snapshot-import] photo parent missing ${photoCatalogId} :: ${card.sourceUrl}`);
        } else {
          const webp = await fs.readFile(localPhotoPath!);
          const ok = await importCatalogPhotoFromWebp(photoCatalogId, webp, card.imageUrl!, {
          attribution: "Belarus.travel",
          licenseCode: "proprietary-approved",
          sourcePageUrl: card.sourceUrl,
          verifiedAt: card.fetchedAt,
          });
          counts[ok ? "photo:imported" : "photo:failed"] = (counts[ok ? "photo:imported" : "photo:failed"] ?? 0) + 1;
        }
      } catch (error) {
        counts["photo:failed"] = (counts["photo:failed"] ?? 0) + 1;
        console.warn(`[snapshot-import] photo failed ${id}: ${error instanceof Error ? error.message : error}`);
      }
    } else if (!hasSnapshotPhoto) {
      counts["photo:missing"] = (counts["photo:missing"] ?? 0) + 1;
    }

    completed += 1;
    if (completed % 25 === 0 || completed === publishableItems.length) {
      console.log(`[snapshot-import] ${completed}/${publishableItems.length} imported/updated`);
    }
  }

  console.log(`[snapshot-import] summary ${JSON.stringify(counts)}`);
  if (args.dryRun) {
    console.log("[snapshot-import] PostgreSQL was NOT modified.");
    return;
  }

  const published = await queryOne<{ count: string }>(
    `SELECT count(*)::text AS count
     FROM location_catalog
     WHERE is_active = true AND content_status = 'published' AND source_url LIKE $1`,
    [`${sourceOrigin}/landmarks/%`],
  );
  console.log(`[snapshot-import] published Belarus.travel rows now=${published?.count ?? "0"}`);
  console.log("[snapshot-import] PostgreSQL WAS modified. Run `npm run rag:index` next so Alesya receives the published catalog content in RAG immediately.");
}

main()
  .catch((error) => {
    console.error("[snapshot-import] FATAL", error instanceof Error ? error.stack ?? error.message : error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await pool.end().catch(() => undefined);
  });
