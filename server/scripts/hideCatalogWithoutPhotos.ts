import "../src/env.js";
import { pool, query } from "../src/db.js";

type Candidate = { id: string; name: string; source_url: string | null };

const BELARUS_TRAVEL_NO_PHOTO_PREDICATE = `
  lc.is_active = true
  AND lc.content_status = 'published'
  AND (
    lc.source_url LIKE 'https://ru.belarus.travel/landmarks/%'
    OR lc.source_reference LIKE 'belarus.travel:%'
  )
  AND NOT EXISTS (
    SELECT 1
    FROM location_catalog_photos lcp
    WHERE lcp.catalog_id = lc.id
      AND lcp.is_approved = true
      AND octet_length(lcp.webp) > 0
  )
`;

async function main() {
  const dryRun = process.argv.slice(2).includes("--dry-run");
  const candidates = await query<Candidate>(
    `SELECT lc.id, lc.name, lc.source_url
     FROM location_catalog lc
     WHERE ${BELARUS_TRAVEL_NO_PHOTO_PREDICATE}
     ORDER BY lc.name, lc.id`,
  );

  console.log(`[catalog-photo-cleanup] Belarus.travel no-photo active published rows=${candidates.length} dryRun=${dryRun}`);
  for (const row of candidates.slice(0, 20)) {
    console.log(`[catalog-photo-cleanup] ${dryRun ? "would-hide" : "hide"} ${row.id} :: ${row.name} :: ${row.source_url ?? "no-source"}`);
  }
  if (candidates.length > 20) console.log(`[catalog-photo-cleanup] ... ${candidates.length - 20} more`);

  if (dryRun || candidates.length === 0) {
    console.log("[catalog-photo-cleanup] PostgreSQL was NOT modified.");
    return;
  }

  // IMPORTANT: update using the exact same SQL predicate that selected the
  // candidates. Do not round-trip ids through a JS array parameter.
  // This removes the only divergence between "rows found" and "rows archived"
  // and makes cleanup deterministic for the live DB state in this statement.
  const changed = await query<{ id: string }>(
    `UPDATE location_catalog lc
     SET is_active = false,
         content_status = 'archived',
         rag_status = 'pending',
         rag_indexed_at = NULL
     WHERE ${BELARUS_TRAVEL_NO_PHOTO_PREDICATE}
     RETURNING lc.id`,
  );

  console.log(`[catalog-photo-cleanup] archived=${changed.length}. These rows disappear from the public catalog but are preserved for referential safety.`);

  const remaining = await query<{ count: string }>(
    `SELECT count(*)::text AS count
     FROM location_catalog lc
     WHERE ${BELARUS_TRAVEL_NO_PHOTO_PREDICATE}`,
  );
  const remainingCount = Number(remaining[0]?.count ?? 0);
  console.log(`[catalog-photo-cleanup] remaining active published no-photo rows=${remainingCount}`);
  if (remainingCount > 0) {
    throw new Error(`Cleanup incomplete: ${remainingCount} Belarus.travel rows are still published without an approved WebP photo.`);
  }
  console.log("[catalog-photo-cleanup] PASS no Belarus.travel public rows without an approved WebP photo.");
  console.log("[catalog-photo-cleanup] Run rag:index afterwards to purge their stale Alesya catalog chunks.");
}

main()
  .catch((error) => {
    console.error("[catalog-photo-cleanup] FATAL", error instanceof Error ? error.stack ?? error.message : error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await pool.end().catch(() => undefined);
  });
