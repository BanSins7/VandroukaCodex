import "../src/env.js";
import { query } from "../src/db.js";

const requiredRelations = [
  "public.location_catalog",
  "public.location_catalog_photos",
  "public.location_catalog_sources",
  "public.location_catalog_photo_candidates",
  "public.location_catalog_photo_history",
  "public.location_catalog_import_runs",
  "public.knowledge_chunks",
] as const;

const requiredCatalogColumns = [
  "theme_tags", "aliases", "unesco_status", "protected_area_tags", "alesya_enabled", "catalog_version",
  "content_status", "source_reference", "rag_status",
] as const;

const missingRelations: string[] = [];
for (const relation of requiredRelations) {
  const rows = await query<{ relation: string | null }>("SELECT to_regclass($1)::text AS relation", [relation]);
  if (!rows[0]?.relation) missingRelations.push(relation);
}

const columnRows = await query<{ column_name: string }>(
  `SELECT column_name FROM information_schema.columns
    WHERE table_schema='public' AND table_name='location_catalog'`,
);
const columns = new Set(columnRows.map((row) => row.column_name));
const missingColumns = requiredCatalogColumns.filter((column) => !columns.has(column));

const photoRows = await query<{ column_name: string }>(
  `SELECT column_name FROM information_schema.columns
    WHERE table_schema='public' AND table_name='location_catalog_photos'`,
);
const photoColumns = new Set(photoRows.map((row) => row.column_name));
const requiredPhotoColumns = ["webp", "width", "height", "attribution", "license_code", "source_page_url", "verified_at", "is_approved"];
const missingPhotoColumns = requiredPhotoColumns.filter((column) => !photoColumns.has(column));

const report = { missingRelations, missingColumns, missingPhotoColumns };
console.log(JSON.stringify(report, null, 2));
if (missingRelations.length || missingColumns.length || missingPhotoColumns.length) {
  console.error("[official-content] Schema preflight failed. Do not run import/publish against this database.");
  process.exitCode = 3;
} else {
  console.log("[official-content] Schema preflight passed.");
}
