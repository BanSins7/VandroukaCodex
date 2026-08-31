import "../src/env.js";
import { query } from "../src/db.js";

const apply = process.argv.includes("--apply");
const requireAll = process.argv.includes("--require-all");

type Candidate = {
  id: string;
  name: string;
  description: string | null;
  city: string | null;
  region: string | null;
  address: string | null;
  lat: string | number;
  lng: string | number;
  alesya_enabled: boolean;
  source_count: string | number;
  photo_ok: boolean;
};

const rows = await query<Candidate>(
  `SELECT lc.id,lc.name,lc.description,lc.city,lc.region,lc.address,lc.lat,lc.lng,lc.alesya_enabled,
          COUNT(DISTINCT lcs.id)::int AS source_count,
          COALESCE(bool_or(
            lcp.is_approved=true AND lcp.attribution IS NOT NULL AND btrim(lcp.attribution)<>'' AND
            lcp.license_code IS NOT NULL AND btrim(lcp.license_code)<>'' AND
            lower(regexp_replace(btrim(lcp.license_code), '[ _]+', '-', 'g')) = ANY(ARRAY[
              'cc0','cc0-1.0','cc-by-2.0','cc-by-3.0','cc-by-4.0',
              'cc-by-sa-2.0','cc-by-sa-3.0','cc-by-sa-4.0','public-domain','pexels-license','proprietary-approved'
            ]::text[]) AND
            lcp.source_page_url IS NOT NULL AND btrim(lcp.source_page_url)<>'' AND lcp.verified_at IS NOT NULL AND
            lcp.webp IS NOT NULL AND (
              (lcp.width >= 1200 AND lcp.height >= 675)
              OR (
                lcs.metadata_json->>'registryKey'='struve-ossownitza'
                AND lcp.width = 920 AND lcp.height = 609
                AND lower(regexp_replace(btrim(lcp.license_code), '[ _]+', '-', 'g'))='proprietary-approved'
                AND lcp.source_url='https://whc.unesco.org/uploads/nominations/1187.pdf'
                AND lcp.source_page_url='https://whc.unesco.org/uploads/nominations/1187.pdf'
              )
            )
          ),false) AS photo_ok
   FROM public.location_catalog lc
   LEFT JOIN public.location_catalog_sources lcs ON lcs.catalog_id=lc.id
   LEFT JOIN public.location_catalog_photos lcp ON lcp.catalog_id=lc.id
   WHERE EXISTS (
       SELECT 1 FROM public.location_catalog_sources registry_source
       WHERE registry_source.catalog_id=lc.id
         AND registry_source.metadata_json->>'sourceRegistry'='belarus-by-v2'
     )
     AND lc.content_status='draft' AND lc.is_active=false
   GROUP BY lc.id,lc.name,lc.description,lc.city,lc.region,lc.address,lc.lat,lc.lng,lc.alesya_enabled
   ORDER BY lc.name,lc.id`,
);

function valid(row: Candidate): string[] {
  const reasons: string[] = [];
  const lat = Number(row.lat); const lng = Number(row.lng);
  if (!row.description?.trim()) reasons.push("description");
  if (!row.city?.trim()) reasons.push("city");
  if (!row.region?.trim()) reasons.push("region");
  if (!row.address?.trim()) reasons.push("address");
  if (!(lat >= 51.2 && lat <= 56.2 && lng >= 23.1 && lng <= 32.9)) reasons.push("coordinates");
  if (Number(row.source_count) < 1) reasons.push("provenance");
  if (!row.photo_ok) reasons.push("approved-photo");
  return reasons;
}

// Intentionally non-public official registry records must never be
// promoted merely because their metadata and photo satisfy normal
// public-card quality gates.
const NEVER_PUBLISH_IDS = new Set<string>([
  "official-polesie-radiation-reserve",
]);

const publishableRows = rows.filter(
  (row) => !NEVER_PUBLISH_IDS.has(row.id),
);

const excluded = rows
  .filter((row) => NEVER_PUBLISH_IDS.has(row.id))
  .map((row) => ({
    id: row.id,
    name: row.name,
    reason: "intentional-non-public-policy",
  }));

const ready = publishableRows.filter((row) => valid(row).length === 0);
const skipped = publishableRows
  .filter((row) => valid(row).length > 0)
  .map((row) => ({
    id: row.id,
    name: row.name,
    missing: valid(row),
  }));
if (apply && ready.length) {
  await query(
    `UPDATE public.location_catalog
     SET content_status='published',is_active=true,moderated_at=now(),moderated_by='catalog:publish:belarus-by',
         rag_status='pending',rag_indexed_at=NULL,last_verified_at=COALESCE(last_verified_at,now())
     WHERE id = ANY($1::text[])`,
    [ready.map((row) => row.id)],
  );
}

console.log(JSON.stringify({
  mode: apply ? "apply" : "preview",
  candidates: publishableRows.length,
  published: apply ? ready.length : 0,
  ready: ready.map((row) => ({
    id: row.id,
    name: row.name,
  })),
  skipped,
  excluded,
}, null, 2));
if (requireAll && skipped.length) process.exitCode = 3;
