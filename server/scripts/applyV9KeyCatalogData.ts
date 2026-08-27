import "../src/env.js";
import { withTransaction } from "../src/db.js";
import { BELARUS_BY_CATALOG_REGISTRY } from "../src/catalog/belarusByRegistry.js";

const apply = process.argv.includes("--apply");

const TARGETS = [
  { key: "augustow-canal", id: "dombrovka-lock-augustow-canal-sopotskin" },
  { key: "polotsk-sophia", id: "saint-sophia-cathedral-polotsk-vitebskaya-oblast" },
  { key: "polotsk-transfiguration", id: "official-polotsk-transfiguration" },
  { key: "kolozha", id: "kalozha-church-grodno-grodnenskaya-oblast" },
  { key: "brest-fortress-tentative", id: "brest-fortress-brest-brestskaya-oblast" },
] as const;

const entries = TARGETS.map((target) => {
  const entry = BELARUS_BY_CATALOG_REGISTRY.find((candidate) => candidate.key === target.key);
  if (!entry?.coordinates || !entry.city || !entry.region || !entry.description || !entry.address) {
    throw new Error(`Incomplete V9 curated registry entry: ${target.key}`);
  }
  return { target, entry };
});

async function main(): Promise<void> {
  if (!apply) {
    console.log(JSON.stringify({ mode: "preview", targets: entries.map(({ target, entry }) => ({ ...target, entry })) }, null, 2));
    return;
  }

  await withTransaction(async (client) => {
    for (const { target, entry } of entries) {
      await client.query(
        `INSERT INTO public.location_catalog (
           id,name_key,name,name_ru,description_key,description,description_ru,
           category,rating,price,duration,image,lat,lng,is_active,city,region,source_category,address,
           content_status,source_reference,last_verified_at,geocoding_source,locale_fallbacks,
           theme_tags,aliases,unesco_status,protected_area_tags,alesya_enabled,taxonomy_verified_at,catalog_version,rag_status
         ) VALUES (
           $1,$2,$3,$3,$4,$5,$5,$6,0,'','','',$7,$8,false,$9,$10,$11,$12,
           'draft',$13,now(),'v9-curated-key-object',ARRAY['en','be','zh']::text[],
           $14::text[],$15::text[],$16,$17::text[],$18,now(),2,'pending'
         )
         ON CONFLICT (id) DO UPDATE SET
           name=CASE WHEN btrim(public.location_catalog.name)='' THEN EXCLUDED.name ELSE public.location_catalog.name END,
           name_ru=COALESCE(NULLIF(public.location_catalog.name_ru,''),EXCLUDED.name_ru),
           description=CASE WHEN btrim(public.location_catalog.description)='' THEN EXCLUDED.description ELSE public.location_catalog.description END,
           description_ru=COALESCE(NULLIF(public.location_catalog.description_ru,''),EXCLUDED.description_ru),
           lat=EXCLUDED.lat,lng=EXCLUDED.lng,city=EXCLUDED.city,region=EXCLUDED.region,address=EXCLUDED.address,
           theme_tags=(SELECT ARRAY(SELECT DISTINCT x FROM unnest(COALESCE(public.location_catalog.theme_tags,ARRAY[]::text[]) || EXCLUDED.theme_tags) x)),
           aliases=(SELECT ARRAY(SELECT DISTINCT x FROM unnest(COALESCE(public.location_catalog.aliases,ARRAY[]::text[]) || EXCLUDED.aliases) x)),
           unesco_status=COALESCE(EXCLUDED.unesco_status,public.location_catalog.unesco_status),
           protected_area_tags=(SELECT ARRAY(SELECT DISTINCT x FROM unnest(COALESCE(public.location_catalog.protected_area_tags,ARRAY[]::text[]) || EXCLUDED.protected_area_tags) x)),
           alesya_enabled=EXCLUDED.alesya_enabled,taxonomy_verified_at=now(),catalog_version=2,
           geocoding_source='v9-curated-key-object',last_verified_at=now(),rag_status='pending',rag_indexed_at=NULL`,
        [
          target.id,
          `catalog.${target.id}.name`,
          entry.name,
          `catalog.${target.id}.description`,
          entry.description,
          entry.category,
          entry.coordinates[0],
          entry.coordinates[1],
          entry.city,
          entry.region,
          entry.sourceCategory ?? entry.category,
          entry.address,
          `v9-key-object:${entry.key}`,
          entry.themeTags,
          entry.aliases,
          entry.unescoStatus ?? null,
          entry.protectedAreaTags ?? [],
          entry.alesyaEnabled ?? true,
        ],
      );

      for (const source of entry.sources) {
        await client.query(
          `INSERT INTO public.location_catalog_sources (
             catalog_id,source_name,source_url,source_type,verified_at,is_primary,metadata_json,updated_at
           ) VALUES ($1,$2,$3,$4,now(),$5,$6::jsonb,now())
           ON CONFLICT (catalog_id,source_url) DO UPDATE SET
             source_name=EXCLUDED.source_name,source_type=EXCLUDED.source_type,verified_at=now(),
             is_primary=EXCLUDED.is_primary,
             metadata_json=COALESCE(public.location_catalog_sources.metadata_json,'{}'::jsonb) || EXCLUDED.metadata_json,
             updated_at=now()`,
          [target.id, source.name, source.url, source.type, Boolean(source.primary), JSON.stringify({ sourceRegistry: "v9-key-object", registryKey: entry.key })],
        );
      }
    }
  });

  console.log(JSON.stringify({ mode: "apply", updated: TARGETS.map((target) => target.id) }, null, 2));
}

main().catch((error) => {
  console.error(error instanceof Error ? error.stack ?? error.message : error);
  process.exit(1);
});
