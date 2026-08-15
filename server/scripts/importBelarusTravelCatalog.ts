import "../src/env.js";
import fs from "node:fs/promises";
import path from "node:path";
import { pool, query, queryOne } from "../src/db.js";
import { importCatalogPhotoFromUrl } from "../src/catalog/photos.js";
import {
  BELARUS_TRAVEL_BASE_URL,
  BELARUS_TRAVEL_REUSE_NOTICE,
  discoverBelarusTravelLandmarks,
  fetchBelarusTravelText,
  geocodeBelarusTravelCard,
  getBelarusTravelGeoapifyApiKey,
  hasBelarusTravelReuseNotice,
  parseBelarusTravelLandmark,
  stableBelarusTravelId,
  type BelarusTravelCard,
} from "../src/catalog/belarusTravel.js";

type Args = {
  dryRun: boolean;
  limit: number | null;
  photos: boolean;
  geocode: boolean;
  concurrency: number;
  baseUrl: string;
  report: string;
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

type ImportResult = {
  url: string;
  id?: string;
  title?: string;
  city?: string | null;
  region?: string | null;
  status: "inserted" | "updated" | "preserved-moderated" | "dry-run" | "skipped" | "failed";
  photo?: "imported" | "skipped" | "failed";
  card?: BelarusTravelCard;
  reason?: string;
};

function parseArgs(argv: string[]): Args {
  const value = (name: string) => argv.find((arg) => arg.startsWith(`${name}=`))?.slice(name.length + 1);
  const limitRaw = value("--limit");
  const concurrencyRaw = Number(value("--concurrency") ?? 3);
  return {
    dryRun: argv.includes("--dry-run"),
    limit: limitRaw ? Math.max(1, Number.parseInt(limitRaw, 10)) : null,
    photos: !argv.includes("--no-photos"),
    geocode: !argv.includes("--no-geocode"),
    concurrency: Number.isFinite(concurrencyRaw) ? Math.max(1, Math.min(6, Math.floor(concurrencyRaw))) : 3,
    baseUrl: value("--base-url") ?? BELARUS_TRAVEL_BASE_URL,
    report: value("--report") ?? path.resolve(process.cwd(), ".cache", "belarus-travel-import-report.json"),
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
      const lat = Number(row.lat); const lng = Number(row.lng);
      if (Number.isFinite(lat) && Number.isFinite(lng) && distanceKm(card.latitude, card.longitude, lat, lng) <= 3) return row;
    }
  }

  // Do not collapse same-named places from different localities. Only use a title-only
  // match when both records lack locality and there was no contradictory proximity signal.
  if (candidates.length === 1 && !card.city && !candidates[0]!.city && card.latitude == null && card.longitude == null) {
    return candidates[0]!;
  }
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
       'published', $16, $17, $18, $18,
       $18, $19, $20, $21,
       $5, ARRAY['en','be','zh']::text[],
       CASE WHEN $14::numeric IS NULL THEN NULL ELSE $16 END, CASE WHEN $14::numeric IS NULL THEN NULL ELSE $17 END, CASE WHEN $14::numeric IS NULL THEN NULL ELSE $18 END,
       CASE WHEN $15::text IS NULL THEN NULL ELSE $16 END, CASE WHEN $15::text IS NULL THEN NULL ELSE $17 END, CASE WHEN $15::text IS NULL THEN NULL ELSE $18 END,
       $29, CASE WHEN $29::int IS NULL THEN NULL ELSE 'belarus.travel' END, CASE WHEN $29::int IS NULL THEN NULL ELSE $18 END,
       CASE WHEN $22::boolean THEN $8 ELSE NULL END, CASE WHEN $22::boolean THEN 'Belarus.travel' ELSE NULL END,
       CASE WHEN $22::boolean THEN 'proprietary-approved' ELSE NULL END, NULL,
       CASE WHEN $22::boolean THEN $18 ELSE NULL END, $22, 'pending',
       $23, $24, $25, $26, $27::text[]
     )`,
    [
      id,
      `catalog.${id}.name`,
      card.title,
      `catalog.${id}.description`,
      card.description,
      card.category,
      legacyPrice(card),
      card.imageUrl ?? "",
      card.latitude,
      card.longitude,
      card.city,
      card.region,
      card.sourceCategory,
      card.entryFee,
      card.workingHours,
      card.sourceUrl,
      `belarus.travel:${card.slug}`,
      verifiedAt,
      staleAfter,
      card.address,
      card.geocodingSource,
      photoRightsApproved,
      card.priceDetails,
      card.contactWebsite,
      card.contactEmail,
      card.contactPhone,
      card.sourceTags,
      card.durationDetails ?? (card.durationMinutes != null ? `${card.durationMinutes} мин.` : ""),
      card.durationMinutes,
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
         source_fetched_at = $4, source_verified_at = $4, last_verified_at = $4, stale_after = $5,
         source_tags = CASE WHEN cardinality(source_tags) = 0 THEN $6::text[] ELSE source_tags END,
         contact_website = COALESCE(contact_website, $7), contact_email = COALESCE(contact_email, $8),
         contact_phone = COALESCE(contact_phone, $9), price_details = COALESCE(price_details, $10)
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
       source_url = $15, source_reference = $16, source_fetched_at = $17, source_verified_at = $17,
       last_verified_at = $17, stale_after = $18, content_status = 'published', is_active = true,
       entry_fee_source_url = CASE WHEN $13::numeric IS NULL THEN NULL ELSE $15 END,
       entry_fee_source_reference = CASE WHEN $13::numeric IS NULL THEN NULL ELSE $16 END,
       entry_fee_verified_at = CASE WHEN $13::numeric IS NULL THEN NULL ELSE $17 END,
       working_hours_source_url = CASE WHEN $14::text IS NULL THEN NULL ELSE $15 END,
       working_hours_source_reference = CASE WHEN $14::text IS NULL THEN NULL ELSE $16 END,
       working_hours_verified_at = CASE WHEN $14::text IS NULL THEN NULL ELSE $17 END,
       image = CASE WHEN $20::boolean THEN COALESCE($19, '') ELSE image END,
       photo_source_url = CASE WHEN $20::boolean THEN $19 ELSE photo_source_url END,
       photo_attribution = CASE WHEN $20::boolean THEN 'Belarus.travel' ELSE photo_attribution END,
       photo_license_code = CASE WHEN $20::boolean THEN 'proprietary-approved' ELSE photo_license_code END,
       photo_license_url = CASE WHEN $20::boolean THEN NULL ELSE photo_license_url END,
       photo_verified_at = CASE WHEN $20::boolean THEN $17 ELSE photo_verified_at END,
       photo_approved = CASE WHEN $20::boolean THEN true ELSE photo_approved END,
       price_details = $21, contact_website = $22, contact_email = $23, contact_phone = $24,
       source_tags = $25::text[], locale_fallbacks = ARRAY['en','be','zh']::text[],
       duration = CASE WHEN $27::int IS NULL THEN duration ELSE $26 END,
       duration_minutes = CASE WHEN $27::int IS NULL THEN duration_minutes ELSE $27 END,
       duration_source = CASE WHEN $27::int IS NULL THEN duration_source ELSE 'belarus.travel' END,
       duration_verified_at = CASE WHEN $27::int IS NULL THEN duration_verified_at ELSE $17 END,
       rag_status = 'pending'
     WHERE id = $1`,
    [
      existing.id, card.title, card.description, card.category, card.sourceCategory, card.city, card.region,
      card.address, card.latitude, card.longitude, card.geocodingSource, legacyPrice(card), card.entryFee,
      card.workingHours, card.sourceUrl, `belarus.travel:${card.slug}`, verifiedAt, staleAfter,
      card.imageUrl, photoRightsApproved, card.priceDetails, card.contactWebsite, card.contactEmail, card.contactPhone, card.sourceTags,
      card.durationDetails ?? (card.durationMinutes != null ? `${card.durationMinutes} мин.` : ""), card.durationMinutes,
    ],
  );
  return "updated";
}

async function importOne(url: string, args: Args, photoRightsApproved: boolean, crawlDelayMs: number): Promise<ImportResult> {
  try {
    const html = await fetchBelarusTravelText(url, { minDelayMs: crawlDelayMs });
    let card = parseBelarusTravelLandmark(html, url);
    if (card.objectKind === "lodging") {
      return { url, title: card.title, city: card.city, region: card.region, status: "skipped", reason: "lodging-owned-by-live-provider", card };
    }
    card = await geocodeBelarusTravelCard(card, { enabled: args.geocode });
    if (card.latitude == null || card.longitude == null) {
      return { url, title: card.title, city: card.city, region: card.region, status: "skipped", reason: "coordinates-not-resolved", card };
    }
    if (args.dryRun) return { url, id: stableBelarusTravelId(url), title: card.title, city: card.city, region: card.region, status: "dry-run", photo: args.photos && card.imageUrl && photoRightsApproved ? "skipped" : undefined, card };

    const existing = await findExisting(card);
    const id = existing?.id ?? stableBelarusTravelId(url);
    const allowPhotoMetadata = photoRightsApproved && Boolean(card.imageUrl);
    let status: ImportResult["status"];
    if (existing) status = await updateCard(existing, card, allowPhotoMetadata);
    else { await insertCard(id, card, allowPhotoMetadata); status = "inserted"; }

    let photo: ImportResult["photo"] = "skipped";
    if (args.photos && card.imageUrl && photoRightsApproved && status !== "preserved-moderated") {
      const ok = await importCatalogPhotoFromUrl(id, card.imageUrl, {
        attribution: "Belarus.travel",
        licenseCode: "proprietary-approved",
        sourcePageUrl: card.sourceUrl,
        verifiedAt: card.fetchedAt,
      });
      photo = ok ? "imported" : "failed";
    }
    return { url, id, title: card.title, city: card.city, region: card.region, status, photo, card };
  } catch (error) {
    return { url, status: "failed", reason: error instanceof Error ? error.message : String(error) };
  }
}

async function writeReport(file: string, report: unknown) {
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(file, `${JSON.stringify(report, null, 2)}\n`, "utf8");
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const geocoder = !args.geocode ? "disabled" : getBelarusTravelGeoapifyApiKey() ? "geoapify" : "nominatim";
  console.log(`[belarus.travel] mode=${args.dryRun ? "dry-run" : "import"} photos=${args.photos} geocode=${geocoder} concurrency=${args.concurrency}`);

  const homeHtml = await fetchBelarusTravelText(new URL("/", args.baseUrl).toString(), { minDelayMs: 0 });
  const reuseNoticeFound = hasBelarusTravelReuseNotice(homeHtml);
  const photoRightsApproved = reuseNoticeFound;
  if (!reuseNoticeFound) {
    const message = `[belarus.travel] reuse notice was not found; expected: ${BELARUS_TRAVEL_REUSE_NOTICE}`;
    if (!args.dryRun) throw new Error(`${message}. Refusing to republish source content.`);
    console.warn(message);
  }

  const discovered = await discoverBelarusTravelLandmarks({
    baseUrl: args.baseUrl,
    limit: args.limit ?? undefined,
    onProgress: (message) => console.log(`[belarus.travel] ${message}`),
  });
  console.log(`[belarus.travel] discovered=${discovered.urls.length} via=${discovered.discovery} crawlDelay=${discovered.robots.crawlDelayMs}ms`);
  if (discovered.robots.warning) console.warn(`[belarus.travel] ${discovered.robots.warning}`);
  if (discovered.urls.length === 0) throw new Error("No /landmarks/* URLs discovered; refusing to modify catalog");

  const results: ImportResult[] = new Array(discovered.urls.length);
  let cursor = 0;
  let completed = 0;
  async function worker() {
    while (true) {
      const index = cursor++;
      if (index >= discovered.urls.length) return;
      results[index] = await importOne(discovered.urls[index]!, args, photoRightsApproved, discovered.robots.crawlDelayMs);
      completed += 1;
      const result = results[index]!;
      console.log(`[belarus.travel] ${completed}/${discovered.urls.length} ${result.status.padEnd(19)} ${result.city ?? "—"} :: ${result.title ?? result.url}${result.reason ? ` :: ${result.reason}` : ""}`);
    }
  }
  await Promise.all(Array.from({ length: Math.min(args.concurrency, discovered.urls.length) }, () => worker()));

  const counts = results.reduce<Record<string, number>>((acc, result) => {
    acc[result.status] = (acc[result.status] ?? 0) + 1;
    if (result.photo) acc[`photo:${result.photo}`] = (acc[`photo:${result.photo}`] ?? 0) + 1;
    return acc;
  }, {});
  const byRegion: Record<string, number> = {};
  const byCity: Record<string, number> = {};
  for (const result of results) {
    if (result.region) byRegion[result.region] = (byRegion[result.region] ?? 0) + 1;
    if (result.city) byCity[result.city] = (byCity[result.city] ?? 0) + 1;
  }
  const unresolvedLocalities = results.filter((result) => result.card?.objectKind === "attraction" && !result.card.city).length;
  const unresolvedCoordinates = results.filter((result) => result.reason === "coordinates-not-resolved").length;
  const lodgingCards = results.filter((result) => result.card?.objectKind === "lodging").length;
  const report = {
    generatedAt: new Date().toISOString(),
    source: args.baseUrl,
    reuseNoticeFound,
    photoRightsApproved,
    robots: discovered.robots,
    discovery: discovered.discovery,
    discovered: discovered.urls.length,
    counts,
    quality: { unresolvedLocalities, unresolvedCoordinates, lodgingCards },
    byRegion,
    byCity,
    results,
  };
  await writeReport(args.report, report);
  console.log(`[belarus.travel] report=${args.report}`);
  console.log(`[belarus.travel] summary ${JSON.stringify(counts)}`);

  if (!args.dryRun) {
    const published = await queryOne<{ count: string }>(
      `SELECT count(*)::text AS count FROM location_catalog WHERE is_active = true AND content_status = 'published' AND source_url LIKE $1`,
      [`${new URL(args.baseUrl).origin}/landmarks/%`],
    );
    console.log(`[belarus.travel] published rows now=${published?.count ?? "0"}`);
    console.log("[belarus.travel] run `npm run rag:index` after the import so Alesya sees the new places immediately.");
  }
}

main()
  .catch((error) => {
    console.error("[belarus.travel] FATAL", error instanceof Error ? error.stack ?? error.message : error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await pool.end().catch(() => undefined);
  });
