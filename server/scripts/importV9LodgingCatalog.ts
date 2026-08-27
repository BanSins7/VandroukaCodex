import "../src/env.js";
import { query, withTransaction } from "../src/db.js";
import { importCatalogPhotoFromUrl } from "../src/catalog/photos.js";
import { resolvePublishablePagePhoto } from "../src/catalog/pagePhoto.js";
import { V9_LODGING_REGISTRY } from "../src/catalog/lodgingRegistry.js";

const apply = process.argv.includes("--apply");
const verifiedAt = new Date();

async function upsertDrafts(): Promise<void> {
  await withTransaction(async (client) => {
    for (const entry of V9_LODGING_REGISTRY) {
      await client.query(
        `INSERT INTO public.location_catalog (
           id,name_key,name,name_ru,description_key,description,description_ru,
           category,rating,price,duration,image,lat,lng,is_active,city,region,source_category,address,
           content_status,source_url,source_reference,source_verified_at,last_verified_at,geocoding_source,
           locale_fallbacks,theme_tags,aliases,protected_area_tags,alesya_enabled,catalog_version,rag_status,
           price_details,contact_website,contact_email,contact_phone,source_tags,
           working_hours,working_hours_source_url,working_hours_verified_at
         ) VALUES (
           $1,$2,$3,$3,$4,$5,$5,
           'culture',0,'','','',$6,$7,false,$8,$9,'lodging',$10,
           'draft',$11,$12,$13,$13,'v9-curated-lodging',
           ARRAY['en','be','zh']::text[],ARRAY[]::text[],ARRAY[]::text[],ARRAY[]::text[],true,2,'pending',
           'Стоимость проживания уточнять на официальном сайте',$11,$14,$15,ARRAY['lodging','accommodation']::text[],
           'Уточнять на официальном сайте',$11,$13
         )
         ON CONFLICT (id) DO UPDATE SET
           name=EXCLUDED.name,name_ru=EXCLUDED.name_ru,description=EXCLUDED.description,description_ru=EXCLUDED.description_ru,
           lat=EXCLUDED.lat,lng=EXCLUDED.lng,city=EXCLUDED.city,region=EXCLUDED.region,address=EXCLUDED.address,
           source_category='lodging',source_url=EXCLUDED.source_url,source_reference=EXCLUDED.source_reference,
           source_verified_at=EXCLUDED.source_verified_at,last_verified_at=EXCLUDED.last_verified_at,
           geocoding_source='v9-curated-lodging',price_details=EXCLUDED.price_details,
           contact_website=EXCLUDED.contact_website,contact_email=EXCLUDED.contact_email,contact_phone=EXCLUDED.contact_phone,
           source_tags=EXCLUDED.source_tags,working_hours=EXCLUDED.working_hours,
           working_hours_source_url=EXCLUDED.working_hours_source_url,working_hours_verified_at=EXCLUDED.working_hours_verified_at,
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
          `v9-lodging:${entry.id}`,
          verifiedAt,
          entry.email ?? null,
          entry.phone ?? null,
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
        [entry.id, entry.sourceName, entry.website, verifiedAt, JSON.stringify({ sourceRegistry: "v9-lodging" })],
      );
    }
  });
}

async function importPhotos(): Promise<Array<{ id: string; imageUrl: string; size: string }>> {
  const imported: Array<{ id: string; imageUrl: string; size: string }> = [];
  for (const entry of V9_LODGING_REGISTRY) {
    const resolved = await resolvePublishablePagePhoto(entry.photoPageUrl);
    const ok = await importCatalogPhotoFromUrl(entry.id, resolved.imageUrl, {
      attribution: `${entry.name} — официальный сайт; публикация одобрена владельцем проекта`,
      licenseCode: "proprietary-approved",
      licenseUrl: entry.website,
      sourcePageUrl: entry.photoPageUrl,
      verifiedAt,
    });
    if (!ok) throw new Error(`Photo import failed for ${entry.id}`);
    imported.push({ id: entry.id, imageUrl: resolved.imageUrl, size: `${resolved.width}x${resolved.height}` });
  }
  return imported;
}

async function publishAll(): Promise<void> {
  const ids = V9_LODGING_REGISTRY.map((entry) => entry.id);
  const readiness = await query<{ id: string; ready: boolean }>(
    `SELECT lc.id,
            (lc.description IS NOT NULL AND btrim(lc.description) <> ''
             AND lc.address IS NOT NULL AND btrim(lc.address) <> ''
             AND lc.city IS NOT NULL AND lc.region IS NOT NULL
             AND lc.lat BETWEEN 51 AND 57 AND lc.lng BETWEEN 23 AND 33
             AND EXISTS (SELECT 1 FROM public.location_catalog_sources s WHERE s.catalog_id=lc.id)
             AND EXISTS (
               SELECT 1 FROM public.location_catalog_photos p
               WHERE p.catalog_id=lc.id AND p.is_approved=true
                 AND p.width >= 1200 AND p.height >= 675
                 AND p.attribution IS NOT NULL AND btrim(p.attribution) <> ''
                 AND p.source_page_url IS NOT NULL AND p.verified_at IS NOT NULL
             )) AS ready
     FROM public.location_catalog lc WHERE lc.id = ANY($1::text[])`,
    [ids],
  );
  const byId = new Map(readiness.map((row) => [row.id, row.ready]));
  const blockers = ids.filter((id) => byId.get(id) !== true);
  if (blockers.length) throw new Error(`Lodging publication blockers: ${blockers.join(", ")}`);

  await query(
    `UPDATE public.location_catalog
     SET content_status='published',is_active=true,last_verified_at=now(),rag_status='pending',rag_indexed_at=NULL
     WHERE id = ANY($1::text[])`,
    [ids],
  );
}

async function main(): Promise<void> {
  if (!apply) {
    console.log(JSON.stringify({ mode: "preview", lodging: V9_LODGING_REGISTRY }, null, 2));
    return;
  }
  await upsertDrafts();
  const photos = await importPhotos();
  await publishAll();
  console.log(JSON.stringify({ mode: "apply", published: V9_LODGING_REGISTRY.map((entry) => entry.id), photos }, null, 2));
}

main().catch((error) => {
  console.error(error instanceof Error ? error.stack ?? error.message : error);
  process.exit(1);
});
