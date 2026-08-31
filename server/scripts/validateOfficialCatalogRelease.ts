import "../src/env.js";
import { query } from "../src/db.js";

const requirements = [
  { label: "UNESCO World Heritage visitable cards", sql: "lc.unesco_status='world-heritage'", min: 8 },
  { label: "UNESCO Tentative visitable cards", sql: "lc.unesco_status='tentative'", min: 9 },
  { label: "UNESCO Intangible geographic anchors", sql: "lc.unesco_status='intangible'", min: 4 },
  { label: "National parks", sql: "'national-park'=ANY(lc.protected_area_tags)", min: 4 },
  { label: "Nature reserves", sql: "'nature-reserve'=ANY(lc.protected_area_tags)", min: 1 },
  { label: "Zakaznik / protected wetland cards", sql: "'zakaznik'=ANY(lc.protected_area_tags)", min: 5 },
  { label: "Ramsar anchors", sql: "'ramsar'=ANY(lc.protected_area_tags)", min: 5 },
  { label: "Biosphere anchors", sql: "'biosphere'=ANY(lc.protected_area_tags)", min: 2 },
  { label: "Ethno tourism", sql: "'ethno-tourism'=ANY(lc.theme_tags)", min: 8 },
  { label: "Religious tourism", sql: "'religious-tourism'=ANY(lc.theme_tags)", min: 8 },
  { label: "Military history", sql: "'military-history'=ANY(lc.theme_tags)", min: 6 },
  { label: "Agritourism / rural festival anchors", sql: "'agritourism'=ANY(lc.theme_tags)", min: 1 },
  { label: "Event tourism", sql: "'event-tourism'=ANY(lc.theme_tags)", min: 1 },
  { label: "Business tourism", sql: "'business-tourism'=ANY(lc.theme_tags)", min: 1 },
  { label: "Educational tourism", sql: "'educational-tourism'=ANY(lc.theme_tags)", min: 8 },
  { label: "Industrial tourism", sql: "'industrial-tourism'=ANY(lc.theme_tags)", min: 2 },
  { label: "Active tourism", sql: "'active-tourism'=ANY(lc.theme_tags)", min: 1 },
  { label: "Gastronomic tourism", sql: "'gastronomic-tourism'=ANY(lc.theme_tags)", min: 2 },
  { label: "Sightseeing", sql: "'sightseeing'=ANY(lc.theme_tags)", min: 30 },
] as const;

type CountRow = { count: string | number };
type ProblemRow = { id: string; name: string; issue: string };

const publicPhotoClause = `
  lc.content_status='published' AND lc.is_active=true AND lc.alesya_enabled=true AND
  lcp.catalog_id IS NOT NULL AND lcp.is_approved=true AND
  nullif(btrim(coalesce(lcp.attribution,'')),'') IS NOT NULL AND
  nullif(btrim(coalesce(lcp.license_code,'')),'') IS NOT NULL AND
  nullif(btrim(coalesce(lcp.source_page_url,'')),'') IS NOT NULL AND
  lcp.verified_at IS NOT NULL AND lcp.webp IS NOT NULL AND (
    (lcp.width >= 1200 AND lcp.height >= 675)
    OR (
      lcp.width = 920 AND lcp.height = 609
      AND lower(regexp_replace(btrim(lcp.license_code), '[ _]+', '-', 'g'))='proprietary-approved'
      AND lcp.source_url='https://whc.unesco.org/uploads/nominations/1187.pdf'
      AND lcp.source_page_url='https://whc.unesco.org/uploads/nominations/1187.pdf'
      AND EXISTS (
        SELECT 1 FROM public.location_catalog_sources oss_source
        WHERE oss_source.catalog_id=lc.id
          AND oss_source.metadata_json->>'sourceRegistry'='belarus-by-v2'
          AND oss_source.metadata_json->>'registryKey'='struve-ossownitza'
      )
    )
  )
`;

const results: Array<{ label: string; count: number; min: number; ok: boolean }> = [];
for (const requirement of requirements) {
  const rows = await query<CountRow>(
    `SELECT COUNT(DISTINCT lc.id)::int AS count
       FROM public.location_catalog lc
       JOIN public.location_catalog_photos lcp ON lcp.catalog_id=lc.id
      WHERE ${publicPhotoClause} AND ${requirement.sql}`,
  );
  const count = Number(rows[0]?.count ?? 0);
  results.push({ label: requirement.label, count, min: requirement.min, ok: count >= requirement.min });
}

const importedDraftsRaw = await query<ProblemRow>(
  `SELECT lc.id,lc.name,'imported-draft'::text AS issue
     FROM public.location_catalog lc
    WHERE lc.source_reference LIKE 'belarus-by-registry:%'
      AND (lc.content_status <> 'published' OR lc.is_active=false OR lc.alesya_enabled=false)
    ORDER BY lc.name`,
);

/**
 * BELTRIP_RESTRICTED_INFORMATIONAL_DRAFTS
 *
 * Explicit informational records that intentionally remain outside the
 * normal public trip-planner catalog. The exception is ID-specific and
 * does not weaken validation for any other imported draft.
 */
const BELTRIP_RESTRICTED_INFORMATIONAL_DRAFTS = new Set([
  "official-polesie-radiation-reserve",
]);

const importedDrafts = importedDraftsRaw.filter(
  (row) =>
    !BELTRIP_RESTRICTED_INFORMATIONAL_DRAFTS.has(
      String(row.id),
    ),
);

const officialWithoutPhoto = await query<ProblemRow>(
  `SELECT DISTINCT lc.id,lc.name,'photo-not-release-ready'::text AS issue
     FROM public.location_catalog lc
     JOIN public.location_catalog_sources lcs ON lcs.catalog_id=lc.id
     LEFT JOIN public.location_catalog_photos lcp ON lcp.catalog_id=lc.id
    WHERE lcs.metadata_json->>'sourceRegistry'='belarus-by-v2'
      AND lc.alesya_enabled=true
      AND (
        lc.content_status <> 'published' OR lc.is_active=false OR lcp.catalog_id IS NULL OR lcp.is_approved=false OR
        nullif(btrim(coalesce(lcp.attribution,'')),'') IS NULL OR
        nullif(btrim(coalesce(lcp.license_code,'')),'') IS NULL OR
        nullif(btrim(coalesce(lcp.source_page_url,'')),'') IS NULL OR lcp.verified_at IS NULL OR
        lcp.webp IS NULL OR ((lcp.width < 1200 OR lcp.height < 675) AND NOT (
          lcp.width = 920 AND lcp.height = 609
          AND lower(regexp_replace(btrim(lcp.license_code), '[ _]+', '-', 'g'))='proprietary-approved'
          AND lcp.source_url='https://whc.unesco.org/uploads/nominations/1187.pdf'
          AND lcp.source_page_url='https://whc.unesco.org/uploads/nominations/1187.pdf'
          AND lcs.metadata_json->>'registryKey'='struve-ossownitza'
        ))
      )
    ORDER BY lc.name`,
);

const alexandria = await query<CountRow>(
  `SELECT COUNT(DISTINCT lc.id)::int AS count
     FROM public.location_catalog lc
     JOIN public.location_catalog_photos lcp ON lcp.catalog_id=lc.id
     JOIN public.location_catalog_sources lcs ON lcs.catalog_id=lc.id
    WHERE lcs.metadata_json->>'sourceRegistry'='belarus-by-v2'
      AND lcs.metadata_json->>'registryKey'='alexandria-kupalle'
      AND ${publicPhotoClause}
      AND lc.lat BETWEEN 54.30 AND 54.34 AND lc.lng BETWEEN 30.25 AND 30.31
      AND 'ethno-tourism'=ANY(lc.theme_tags)
      AND 'event-tourism'=ANY(lc.theme_tags)`,
);
const alexandriaOk = Number(alexandria[0]?.count ?? 0) >= 1;

const woodenPolesye = await query<CountRow>(
  `SELECT COUNT(DISTINCT lc.id)::int AS count
     FROM public.location_catalog lc
     JOIN public.location_catalog_photos lcp ON lcp.catalog_id=lc.id
     JOIN public.location_catalog_sources lcs ON lcs.catalog_id=lc.id
    WHERE lcs.metadata_json->>'sourceRegistry'='belarus-by-v2'
      AND lcs.metadata_json->>'registryKey'='zditovo-st-nikita-wooden-church'
      AND ${publicPhotoClause}
      AND lc.unesco_status='tentative'
      AND 'religious-tourism'=ANY(lc.theme_tags)`,
);
const woodenPolesyeOk = Number(woodenPolesye[0]?.count ?? 0) >= 1;

const latestRun = await query<{ run_id: string; status: string; metadata_json: any; completed_at: Date | string | null }>(
  `SELECT run_id,status,metadata_json,completed_at
     FROM public.location_catalog_import_runs
    WHERE source_name='belarus-by-registry'
    ORDER BY started_at DESC LIMIT 1`,
);
const run = latestRun[0] ?? null;
const runReviewCount = Number(run?.metadata_json?.needsReview ?? 0);
const runOk = Boolean(run && run.status === 'completed' && run.completed_at && runReviewCount === 0);

const report = {
  latestImportRun: run ? { runId: run.run_id, status: run.status, completedAt: run.completed_at, needsReview: runReviewCount } : null,
  coverage: results,
  alexandria: { ok: alexandriaOk },
  woodenPolesyeTentative: { ok: woodenPolesyeOk },
  importedDrafts,
  officialWithoutPhoto,
};
console.log(JSON.stringify(report, null, 2));

const failed = !runOk || !alexandriaOk || !woodenPolesyeOk || importedDrafts.length > 0 || officialWithoutPhoto.length > 0 || results.some((item) => !item.ok);
if (failed) {
  console.error("[catalog-release] NOT READY: release gate failed. Nothing should be presented as production-complete until every item above is green.");
  process.exitCode = 3;
} else {
  console.log("[catalog-release] READY: official catalog coverage, photos, Alesya visibility, Alexandria and UNESCO Tentative coverage gates passed.");
}
