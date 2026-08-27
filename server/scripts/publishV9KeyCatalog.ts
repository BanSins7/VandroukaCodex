import "../src/env.js";
import { query } from "../src/db.js";

const apply = process.argv.includes("--apply");
const TARGET_IDS = [
  "dombrovka-lock-augustow-canal-sopotskin",
  "saint-sophia-cathedral-polotsk-vitebskaya-oblast",
  "official-polotsk-transfiguration",
  "kalozha-church-grodno-grodnenskaya-oblast",
  "brest-fortress-brest-brestskaya-oblast",
] as const;

type ReadinessRow = {
  id: string;
  description_ok: boolean;
  address_ok: boolean;
  geo_ok: boolean;
  source_ok: boolean;
  photo_ok: boolean;
};

async function main(): Promise<void> {
  const rows = await query<ReadinessRow>(
    `SELECT lc.id,
       (lc.description IS NOT NULL AND btrim(lc.description) <> '') AS description_ok,
       (lc.address IS NOT NULL AND btrim(lc.address) <> '') AS address_ok,
       (lc.city IS NOT NULL AND btrim(lc.city) <> '' AND lc.region IS NOT NULL AND btrim(lc.region) <> ''
        AND lc.lat BETWEEN 51 AND 57 AND lc.lng BETWEEN 23 AND 33) AS geo_ok,
       EXISTS (SELECT 1 FROM public.location_catalog_sources s WHERE s.catalog_id=lc.id) AS source_ok,
       EXISTS (
         SELECT 1 FROM public.location_catalog_photos p
         WHERE p.catalog_id=lc.id AND p.is_approved=true AND p.webp IS NOT NULL
           AND p.width >= 1200 AND p.height >= 675
           AND p.attribution IS NOT NULL AND btrim(p.attribution) <> ''
           AND lower(regexp_replace(btrim(p.license_code), '[ _]+', '-', 'g')) = ANY(ARRAY[
             'cc0','cc0-1.0','cc-by-2.0','cc-by-3.0','cc-by-4.0',
             'cc-by-sa-2.0','cc-by-sa-3.0','cc-by-sa-4.0','public-domain','pexels-license','proprietary-approved'
           ]::text[])
           AND p.source_page_url IS NOT NULL AND p.verified_at IS NOT NULL
       ) AS photo_ok
     FROM public.location_catalog lc
     WHERE lc.id = ANY($1::text[])`,
    [[...TARGET_IDS]],
  );
  const byId = new Map(rows.map((row) => [row.id, row]));
  const blockers = TARGET_IDS.flatMap((id) => {
    const row = byId.get(id);
    if (!row) return [`${id}:missing`];
    const failed = (["description_ok", "address_ok", "geo_ok", "source_ok", "photo_ok"] as const)
      .filter((key) => !row[key]);
    return failed.length ? [`${id}:${failed.join("+")}`] : [];
  });
  if (blockers.length) throw new Error(`V9 key catalog blockers: ${blockers.join(", ")}`);

  if (apply) {
    await query(
      `UPDATE public.location_catalog
       SET content_status='published',is_active=true,last_verified_at=now(),rag_status='pending',rag_indexed_at=NULL
       WHERE id = ANY($1::text[])`,
      [[...TARGET_IDS]],
    );
  }
  console.log(JSON.stringify({ mode: apply ? "apply" : "preview", ready: [...TARGET_IDS] }, null, 2));
}

main().catch((error) => {
  console.error(error instanceof Error ? error.stack ?? error.message : error);
  process.exit(1);
});
