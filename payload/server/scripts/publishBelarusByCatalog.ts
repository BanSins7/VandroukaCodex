import "../src/env.js";
import { query } from "../src/db.js";

const apply = process.argv.includes("--apply");

type Candidate = {
  id: string;
  name: string;
  description: string | null;
  city: string | null;
  region: string | null;
  lat: string | number;
  lng: string | number;
  alesya_enabled: boolean;
  source_count: string | number;
  photo_ok: boolean;
};

const rows = await query<Candidate>(
  `SELECT lc.id,lc.name,lc.description,lc.city,lc.region,lc.lat,lc.lng,lc.alesya_enabled,
          COUNT(DISTINCT lcs.id)::int AS source_count,
          COALESCE(bool_or(
            lcp.is_approved=true AND lcp.attribution IS NOT NULL AND btrim(lcp.attribution)<>'' AND
            lcp.license_code IS NOT NULL AND btrim(lcp.license_code)<>'' AND
            lcp.source_page_url IS NOT NULL AND btrim(lcp.source_page_url)<>'' AND lcp.verified_at IS NOT NULL AND
            lcp.webp IS NOT NULL AND lcp.width >= 1200 AND lcp.height >= 675
          ),false) AS photo_ok
   FROM public.location_catalog lc
   LEFT JOIN public.location_catalog_sources lcs ON lcs.catalog_id=lc.id
   LEFT JOIN public.location_catalog_photos lcp ON lcp.catalog_id=lc.id
   WHERE lc.source_reference LIKE 'belarus-by-registry:%'
     AND lc.content_status='draft' AND lc.is_active=false
   GROUP BY lc.id,lc.name,lc.description,lc.city,lc.region,lc.lat,lc.lng,lc.alesya_enabled
   ORDER BY lc.name,lc.id`,
);

function valid(row: Candidate): string[] {
  const reasons: string[] = [];
  const lat = Number(row.lat); const lng = Number(row.lng);
  if (!row.description?.trim()) reasons.push("description");
  if (!row.city?.trim()) reasons.push("city");
  if (!row.region?.trim()) reasons.push("region");
  if (!(lat >= 51.2 && lat <= 56.2 && lng >= 23.1 && lng <= 32.9)) reasons.push("coordinates");
  if (Number(row.source_count) < 1) reasons.push("provenance");
  if (!row.photo_ok) reasons.push("approved-photo");
  if (!row.alesya_enabled) reasons.push("alesya-disabled");
  return reasons;
}

const ready = rows.filter((row) => valid(row).length === 0);
const skipped = rows.filter((row) => valid(row).length > 0).map((row) => ({ id: row.id, name: row.name, missing: valid(row) }));
if (apply && skipped.length) {
  console.error(`[belarus-by] publish refused: ${skipped.length} imported draft(s) are not release-ready. No draft was published.`);
  process.exitCode = 3;
} else if (apply && ready.length) {
  await query(
    `UPDATE public.location_catalog
     SET content_status='published',is_active=true,moderated_at=now(),moderated_by='catalog:publish:belarus-by',
         rag_status='pending',rag_indexed_at=NULL,last_verified_at=COALESCE(last_verified_at,now())
     WHERE id = ANY($1::text[])`,
    [ready.map((row) => row.id)],
  );
}

console.log(JSON.stringify({ mode: apply ? "apply" : "preview", candidates: rows.length, ready: ready.map((row) => ({ id: row.id, name: row.name })), skipped }, null, 2));
if (!apply && skipped.length) process.exitCode = 3;
