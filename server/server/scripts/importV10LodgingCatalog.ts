import "../src/env.js";
import { query, withTransaction } from "../src/db.js";
import { importCatalogPhotoFromUrl, probeCatalogPhotoFromUrl } from "../src/catalog/photos.js";
import { resolvePublishablePagePhoto } from "../src/catalog/pagePhoto.js";
import { V10_LODGING_REGISTRY, type V10LodgingEntry } from "../src/catalog/lodgingRegistry.js";

const apply = process.argv.includes("--apply");
const requireAll = process.argv.includes("--require-all");
const noPhotos = process.argv.includes("--no-photos");
const verifiedAt = new Date();
const MIN_WIDTH = 1200;
const MIN_HEIGHT = 675;

type PhotoResult = {
  id: string;
  status: "existing" | "imported" | "failed" | "skipped";
  imageUrl?: string;
  size?: string;
  error?: string;
};

type Readiness = {
  id: string;
  ready: boolean;
  photo_ok: boolean;
  source_ok: boolean;
  description_ok: boolean;
  address_ok: boolean;
  geo_ok: boolean;
};

async function upsertDrafts(): Promise<void> {
  await withTransaction(async (client) => {
    for (const entry of V10_LODGING_REGISTRY) {
      await client.query(
        `INSERT INTO public.location_catalog AS existing (
           id,name_key,name,name_ru,description_key,description,description_ru,
           category,rating,price,duration,image,lat,lng,is_active,city,region,source_category,address,
           content_status,source_url,source_reference,source_verified_at,last_verified_at,geocoding_source,
           locale_fallbacks,theme_tags,aliases,protected_area_tags,alesya_enabled,catalog_version,rag_status,
           price_details,contact_website,contact_email,contact_phone,source_tags,
           working_hours,working_hours_source_url,working_hours_verified_at
         ) VALUES (
           $1,$2,$3,$3,$4,$5,$5,
           'culture',0,'','','',$6,$7,false,$8,$9,'lodging',$10,
           'draft',$11,$12,$13,$13,'v10-curated-lodging',
           ARRAY['en','be','zh']::text[],ARRAY['lodging']::text[],ARRAY[]::text[],ARRAY[]::text[],true,2,'pending',
           'Стоимость проживания уточнять на официальном сайте',$11,$14,$15,$16::text[],
           $17,$11,$13
         )
         ON CONFLICT (id) DO UPDATE SET
           name=EXCLUDED.name,name_ru=EXCLUDED.name_ru,description=EXCLUDED.description,description_ru=EXCLUDED.description_ru,
           lat=EXCLUDED.lat,lng=EXCLUDED.lng,city=EXCLUDED.city,region=EXCLUDED.region,address=EXCLUDED.address,
           source_category='lodging',source_url=EXCLUDED.source_url,source_reference=EXCLUDED.source_reference,
           source_verified_at=EXCLUDED.source_verified_at,last_verified_at=EXCLUDED.last_verified_at,
           geocoding_source='v10-curated-lodging',price_details=EXCLUDED.price_details,
           contact_website=EXCLUDED.contact_website,contact_email=EXCLUDED.contact_email,contact_phone=EXCLUDED.contact_phone,
           source_tags=EXCLUDED.source_tags,theme_tags=(SELECT ARRAY(SELECT DISTINCT x FROM unnest(COALESCE(existing.theme_tags,ARRAY[]::text[]) || ARRAY['lodging']::text[]) x)),
           working_hours=EXCLUDED.working_hours,working_hours_source_url=EXCLUDED.working_hours_source_url,
           working_hours_verified_at=EXCLUDED.working_hours_verified_at,alesya_enabled=true,
           rag_status='pending',rag_indexed_at=NULL`,
        [
          entry.id,
          `catalog.${entry.id}.name`,
          entry.name,
          `catalog.${entry.id}.description`,
          entry.description,
          entry.coordinates[0],
          entry.coordinates[1],
          entry.city,
          entry.region,
          entry.address,
          entry.website,
          `v10-lodging:${entry.id}`,
          verifiedAt,
          entry.email ?? null,
          entry.phone ?? null,
          entry.sourceTags ?? ["lodging", "accommodation"],
          entry.workingHours ?? "Уточнять перед бронированием",
        ],
      );

      await client.query(
        `INSERT INTO public.location_catalog_sources (
           catalog_id,source_name,source_url,source_type,fetched_at,verified_at,is_primary,metadata_json,updated_at
         ) VALUES ($1,$2,$3,'official-object',$4,$4,true,$5::jsonb,now())
         ON CONFLICT (catalog_id,source_url) DO UPDATE SET
           source_name=EXCLUDED.source_name,source_type=EXCLUDED.source_type,
           fetched_at=EXCLUDED.fetched_at,verified_at=EXCLUDED.verified_at,is_primary=true,
           metadata_json=COALESCE(public.location_catalog_sources.metadata_json,'{}'::jsonb) || EXCLUDED.metadata_json,
           updated_at=now()`,
        [
          entry.id,
          entry.sourceName,
          entry.website,
          verifiedAt,
          JSON.stringify({ sourceRegistry: "v10-lodging", priority: entry.priority }),
        ],
      );
    }
  });
}

async function hasGoodPhoto(id: string): Promise<boolean> {
  const rows = await query<{ ok: boolean }>(
    `SELECT EXISTS (
       SELECT 1 FROM public.location_catalog_photos p
       WHERE p.catalog_id=$1 AND p.is_approved=true AND p.webp IS NOT NULL
         AND p.width >= $2 AND p.height >= $3
         AND p.attribution IS NOT NULL AND btrim(p.attribution) <> ''
         AND p.license_code IS NOT NULL AND btrim(p.license_code) <> ''
         AND p.source_page_url IS NOT NULL AND btrim(p.source_page_url) <> ''
         AND p.verified_at IS NOT NULL
     ) AS ok`,
    [id, MIN_WIDTH, MIN_HEIGHT],
  );
  return Boolean(rows[0]?.ok);
}

async function resolveEntryPhoto(entry: V10LodgingEntry): Promise<{ imageUrl: string; width: number; height: number }> {
  const failures: string[] = [];
  if (entry.photoUrl) {
    try {
      const probe = await probeCatalogPhotoFromUrl(entry.photoUrl);
      if (probe.width >= MIN_WIDTH && probe.height >= MIN_HEIGHT) {
        return { imageUrl: entry.photoUrl, width: probe.width, height: probe.height };
      }
      failures.push(`direct ${probe.width}x${probe.height}`);
    } catch (error) {
      failures.push(`direct: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  for (const page of [...new Set([entry.photoPageUrl, entry.website].filter(Boolean))]) {
    try {
      return await resolvePublishablePagePhoto(page);
    } catch (error) {
      failures.push(`${page}: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
  throw new Error(failures.join(" | ") || "No usable photo source");
}

async function importPhotos(): Promise<PhotoResult[]> {
  const results: PhotoResult[] = [];
  for (const entry of V10_LODGING_REGISTRY) {
    if (await hasGoodPhoto(entry.id)) {
      results.push({ id: entry.id, status: "existing" });
      continue;
    }
    if (noPhotos) {
      results.push({ id: entry.id, status: "skipped" });
      continue;
    }
    try {
      const resolved = await resolveEntryPhoto(entry);
      if (apply) {
        const ok = await importCatalogPhotoFromUrl(entry.id, resolved.imageUrl, {
          attribution: `${entry.name} — источник карточки; публикация одобрена владельцем проекта`,
          licenseCode: "proprietary-approved",
          licenseUrl: entry.website,
          sourcePageUrl: entry.photoPageUrl || entry.website,
          verifiedAt,
        });
        if (!ok) throw new Error("catalog photo importer returned false");
      }
      results.push({
        id: entry.id,
        status: apply ? "imported" : "skipped",
        imageUrl: resolved.imageUrl,
        size: `${resolved.width}x${resolved.height}`,
      });
    } catch (error) {
      results.push({ id: entry.id, status: "failed", error: error instanceof Error ? error.message : String(error) });
    }
  }
  return results;
}

async function readiness(): Promise<Readiness[]> {
  const ids = V10_LODGING_REGISTRY.map((entry) => entry.id);
  return query<Readiness>(
    `SELECT lc.id,
            (lc.description IS NOT NULL AND btrim(lc.description) <> '') AS description_ok,
            (lc.address IS NOT NULL AND btrim(lc.address) <> '') AS address_ok,
            (lc.lat BETWEEN 51 AND 57 AND lc.lng BETWEEN 23 AND 33) AS geo_ok,
            EXISTS (SELECT 1 FROM public.location_catalog_sources s WHERE s.catalog_id=lc.id) AS source_ok,
            EXISTS (
              SELECT 1 FROM public.location_catalog_photos p
              WHERE p.catalog_id=lc.id AND p.is_approved=true AND p.webp IS NOT NULL
                AND p.width >= $2 AND p.height >= $3
                AND p.attribution IS NOT NULL AND btrim(p.attribution) <> ''
                AND p.license_code IS NOT NULL AND btrim(p.license_code) <> ''
                AND p.source_page_url IS NOT NULL AND p.verified_at IS NOT NULL
            ) AS photo_ok,
            (lc.description IS NOT NULL AND btrim(lc.description) <> ''
             AND lc.address IS NOT NULL AND btrim(lc.address) <> ''
             AND lc.city IS NOT NULL AND btrim(lc.city) <> ''
             AND lc.region IS NOT NULL AND btrim(lc.region) <> ''
             AND lc.lat BETWEEN 51 AND 57 AND lc.lng BETWEEN 23 AND 33
             AND EXISTS (SELECT 1 FROM public.location_catalog_sources s WHERE s.catalog_id=lc.id)
             AND EXISTS (
               SELECT 1 FROM public.location_catalog_photos p
               WHERE p.catalog_id=lc.id AND p.is_approved=true AND p.webp IS NOT NULL
                 AND p.width >= $2 AND p.height >= $3
                 AND p.attribution IS NOT NULL AND btrim(p.attribution) <> ''
                 AND p.license_code IS NOT NULL AND btrim(p.license_code) <> ''
                 AND p.source_page_url IS NOT NULL AND p.verified_at IS NOT NULL
             )) AS ready
     FROM public.location_catalog lc WHERE lc.id = ANY($1::text[])
     ORDER BY lc.id`,
    [ids, MIN_WIDTH, MIN_HEIGHT],
  );
}

async function publishReady(rows: Readiness[]): Promise<{ published: string[]; blocked: Array<{ id: string; missing: string[] }> }> {
  const readyIds = rows.filter((row) => row.ready).map((row) => row.id);
  const byId = new Map(rows.map((row) => [row.id, row]));
  const blocked = V10_LODGING_REGISTRY
    .filter((entry) => !byId.get(entry.id)?.ready)
    .map((entry) => {
      const row = byId.get(entry.id);
      const missing: string[] = [];
      if (!row) missing.push("row");
      else {
        if (!row.description_ok) missing.push("description");
        if (!row.address_ok) missing.push("address");
        if (!row.geo_ok) missing.push("coordinates");
        if (!row.source_ok) missing.push("source");
        if (!row.photo_ok) missing.push("photo");
      }
      return { id: entry.id, missing };
    });

  if (apply && readyIds.length) {
    await query(
      `UPDATE public.location_catalog
       SET content_status='published',is_active=true,last_verified_at=now(),moderated_at=now(),
           moderated_by='catalog:import:v10-lodging',rag_status='pending',rag_indexed_at=NULL
       WHERE id = ANY($1::text[])`,
      [readyIds],
    );
  }
  return { published: readyIds, blocked };
}

async function main(): Promise<void> {
  const countsByRegion = Object.fromEntries(
    [...new Set(V10_LODGING_REGISTRY.map((entry) => entry.region))]
      .sort()
      .map((region) => [region, V10_LODGING_REGISTRY.filter((entry) => entry.region === region).length]),
  );

  if (!apply) {
    console.log(JSON.stringify({
      mode: "preview",
      total: V10_LODGING_REGISTRY.length,
      required: V10_LODGING_REGISTRY.filter((entry) => entry.priority === "required").length,
      regional: V10_LODGING_REGISTRY.filter((entry) => entry.priority === "regional").length,
      curated: V10_LODGING_REGISTRY.filter((entry) => entry.priority === "curated").length,
      countsByRegion,
      lodging: V10_LODGING_REGISTRY,
    }, null, 2));
    return;
  }

  await upsertDrafts();
  const photos = await importPhotos();
  const rows = await readiness();
  const release = await publishReady(rows);
  const failedPhotos = photos.filter((item) => item.status === "failed");

  const report = {
    mode: "apply",
    total: V10_LODGING_REGISTRY.length,
    countsByRegion,
    published: release.published.length,
    blocked: release.blocked,
    failedPhotos,
    photos,
  };
  console.log(JSON.stringify(report, null, 2));

  if (requireAll && (release.blocked.length || failedPhotos.length)) process.exit(3);
}

main().catch((error) => {
  console.error(error instanceof Error ? error.stack ?? error.message : error);
  process.exit(1);
});
