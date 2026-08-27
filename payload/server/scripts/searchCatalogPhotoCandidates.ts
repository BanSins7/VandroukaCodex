import "../src/env.js";
import { query } from "../src/db.js";
import { searchAndStorePhotoCandidates, type PhotoProvider } from "../src/catalog/photoCandidates.js";

const ALLOWED_PROVIDERS = new Set<PhotoProvider>(["wikimedia", "openverse", "pexels", "unsplash"]);

function stringFlag(prefix: string): string | undefined {
  return process.argv.find((arg) => arg.startsWith(`${prefix}=`))?.slice(prefix.length + 1).trim() || undefined;
}

function intFlag(prefix: string, fallback: number, max: number): number {
  const raw = stringFlag(prefix);
  const parsed = raw ? Number.parseInt(raw, 10) : fallback;
  return Number.isInteger(parsed) && parsed > 0 ? Math.min(parsed, max) : fallback;
}

function nonNegativeIntFlag(prefix: string, fallback: number, max: number): number {
  const raw = stringFlag(prefix);
  const parsed = raw ? Number.parseInt(raw, 10) : fallback;
  return Number.isInteger(parsed) && parsed >= 0 ? Math.min(parsed, max) : fallback;
}

function providerFlag(): PhotoProvider[] | undefined {
  const raw = stringFlag("--providers");
  if (!raw) return undefined;
  const providers = [...new Set(raw.split(",").map((item) => item.trim().toLowerCase()).filter(Boolean))];
  const invalid = providers.filter((item) => !ALLOWED_PROVIDERS.has(item as PhotoProvider));
  if (invalid.length) throw new Error(`Unknown providers: ${invalid.join(", ")}`);
  return providers as PhotoProvider[];
}

const id = stringFlag("--id");
const limit = intFlag("--limit", 25, 200);
const offset = nonNegativeIntFlag("--offset", 0, 100_000);
const perProvider = intFlag("--per-provider", 8, 20);
const providers = providerFlag();

const rows = id
  ? await query<{ id: string; name: string }>(
      `SELECT id,name FROM public.location_catalog WHERE id=$1 LIMIT 1`,
      [id],
    )
  : await query<{ id: string; name: string }>(
      `SELECT lc.id,lc.name
       FROM public.location_catalog lc
       LEFT JOIN public.location_catalog_photos lcp ON lcp.catalog_id=lc.id
       WHERE lc.catalog_version >= 2
         AND (
           lcp.catalog_id IS NULL OR lcp.is_approved=false OR lcp.attribution IS NULL OR btrim(lcp.attribution)='' OR
           lcp.license_code IS NULL OR btrim(lcp.license_code)='' OR lcp.source_page_url IS NULL OR
           btrim(lcp.source_page_url)='' OR lcp.verified_at IS NULL
         )
       ORDER BY (lc.content_status='published' AND lc.is_active) DESC, lc.name ASC, lc.id ASC
       LIMIT $1 OFFSET $2`,
      [limit, offset],
    );

if (id && rows.length === 0) throw new Error(`Catalog location not found: ${id}`);
if (rows.length === 0) {
  console.log(JSON.stringify({ scanned: 0, found: 0, warnings: [], message: "No catalog places need photo candidates" }, null, 2));
  process.exit(0);
}

const report: Array<{ id: string; name: string; candidates: number; warnings: string[] }> = [];
for (let index = 0; index < rows.length; index += 1) {
  const row = rows[index]!;
  try {
    const result = await searchAndStorePhotoCandidates(row.id, { providers, perProvider });
    report.push({ id: row.id, name: row.name, candidates: result.candidates.length, warnings: result.warnings });
    console.error(`[catalog-photos] ${index + 1}/${rows.length} ${row.name}: candidates=${result.candidates.length} warnings=${result.warnings.length}`);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    report.push({ id: row.id, name: row.name, candidates: 0, warnings: [message] });
    console.error(`[catalog-photos] ${index + 1}/${rows.length} ${row.name}: ${message}`);
  }
  if (index + 1 < rows.length) await new Promise((resolve) => setTimeout(resolve, 250));
}

console.log(JSON.stringify({
  scanned: rows.length,
  offset: id ? 0 : offset,
  found: report.reduce((sum, item) => sum + item.candidates, 0),
  placesWithWarnings: report.filter((item) => item.warnings.length > 0).length,
  providers: providers ?? ["wikimedia", "openverse", "pexels", "unsplash"],
  items: report,
}, null, 2));
