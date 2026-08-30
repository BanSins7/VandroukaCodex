import "../src/env.js";
import { query } from "../src/db.js";
import {
  approvePhotoCandidate,
  searchAndStorePhotoCandidates,
  type PhotoCandidate,
} from "../src/catalog/photoCandidates.js";
import { isAllowedPhotoLicense } from "../src/catalog/contracts.js";

const apply = process.argv.includes("--apply");
const requireAll = process.argv.includes("--require-all");
const limitArg = process.argv.find((arg) => arg.startsWith("--limit="))?.split("=")[1];
const limit = Math.max(1, Math.min(250, Number.parseInt(limitArg || "250", 10) || 250));

const STOP = new Set([
  "беларусь", "белорусский", "белорусская", "национальный", "национального", "парк", "заказник",
  "республиканский", "область", "район", "музей", "комплекс", "церковь", "костел", "костёл", "замок",
  "площадка", "праздника", "традиция", "обряд", "центр", "государственный", "the", "national", "park",
  "belarus", "museum", "church", "castle", "complex", "reserve",
]);

function norm(value: string | null | undefined): string {
  return String(value ?? "")
    .toLowerCase()
    .replace(/ё/g, "е")
    .normalize("NFKD")
    .replace(/[^a-zа-я0-9]+/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function strongTokens(values: Array<string | null | undefined>): string[] {
  return [...new Set(values.flatMap((value) => norm(value).split(" "))
    .filter((token) => token.length >= 4 && !STOP.has(token)))];
}

function confidentCandidate(row: { name: string; city: string | null; aliases: string[] | null }, candidate: PhotoCandidate): boolean {
  if (candidate.provider !== "wikimedia" || !candidate.rightsVerified || !candidate.licenseCode || !candidate.attribution) return false;
  if (!isAllowedPhotoLicense(candidate.licenseCode)) return false;
  if ((candidate.width ?? 0) < 1400 || (candidate.height ?? 0) < 700) return false;
  if (candidate.score < 5.3) return false;

  const title = norm(candidate.title);
  const nameTokens = strongTokens([row.name, ...(row.aliases ?? [])]);
  const matches = nameTokens.filter((token) => title.includes(token));
  const longDistinctive = matches.some((token) => token.length >= 7);
  const city = norm(row.city);
  const cityMatch = Boolean(city && city.split(" ").some((token) => token.length >= 4 && title.includes(token)));

  // Two independent name tokens is strong enough. For short names such as
  // "Ельня" or Struve station names, require a long distinctive token plus a
  // city match or a high provider score.
  return matches.length >= 2 || (longDistinctive && (cityMatch || candidate.score >= 6.8));
}

type Row = { id: string; name: string; city: string | null; aliases: string[] | null };
const rows = await query<Row>(
  `SELECT DISTINCT lc.id,lc.name,lc.city,lc.aliases,
          (lc.content_status='published' AND lc.is_active) AS published_active
   FROM public.location_catalog lc
   JOIN public.location_catalog_sources lcs ON lcs.catalog_id=lc.id
   LEFT JOIN public.location_catalog_photos lcp ON lcp.catalog_id=lc.id
   WHERE lcs.metadata_json->>'sourceRegistry'='belarus-by-v2'
     AND (
       lcp.catalog_id IS NULL OR lcp.is_approved=false OR lcp.attribution IS NULL OR btrim(lcp.attribution)='' OR
       lcp.license_code IS NULL OR btrim(lcp.license_code)='' OR lcp.source_page_url IS NULL OR
       btrim(lcp.source_page_url)='' OR lcp.verified_at IS NULL OR lcp.webp IS NULL OR
       ((lcp.width < 1200 OR lcp.height < 675) AND NOT (
         lcs.metadata_json->>'registryKey'='struve-ossownitza'
         AND lcp.width = 920 AND lcp.height = 609
         AND lower(regexp_replace(btrim(lcp.license_code), '[ _]+', '-', 'g'))='proprietary-approved'
         AND lcp.source_url='https://whc.unesco.org/uploads/nominations/1187.pdf'
         AND lcp.source_page_url='https://whc.unesco.org/uploads/nominations/1187.pdf'
       ))
     )
   ORDER BY published_active DESC,lc.name ASC,lc.id ASC
   LIMIT $1`,
  [limit],
);

const report: Array<Record<string, unknown>> = [];
let approved = 0;
for (let index = 0; index < rows.length; index += 1) {
  const row = rows[index]!;
  try {
    const result = await searchAndStorePhotoCandidates(row.id, { providers: ["wikimedia"], perProvider: 20 });
    const candidate = result.candidates.find((item) => item.status !== "rejected" && confidentCandidate(row, item));
    if (!candidate?.id) {
      report.push({ id: row.id, name: row.name, status: "needs-photo-review", candidates: result.candidates.length, warnings: result.warnings });
      continue;
    }
    if (apply) {
      await approvePhotoCandidate(row.id, candidate.id);
      approved += 1;
    }
    report.push({
      id: row.id,
      name: row.name,
      status: apply ? "approved" : "would-approve",
      candidateId: candidate.id,
      candidateTitle: candidate.title,
      score: candidate.score,
      license: candidate.licenseCode,
      sourcePage: candidate.sourcePageUrl,
    });
  } catch (error) {
    report.push({ id: row.id, name: row.name, status: "error", error: error instanceof Error ? error.message : String(error) });
  }
  if (index + 1 < rows.length) await new Promise((resolve) => setTimeout(resolve, 3000));
}

const unresolved = report.filter((item) => item.status === "needs-photo-review" || item.status === "error");
const remainingRows = await query<{ count: string | number }>(
  `SELECT COUNT(DISTINCT lc.id)::int AS count
     FROM public.location_catalog lc
     JOIN public.location_catalog_sources lcs ON lcs.catalog_id=lc.id
     LEFT JOIN public.location_catalog_photos lcp ON lcp.catalog_id=lc.id
    WHERE lcs.metadata_json->>'sourceRegistry'='belarus-by-v2'
      AND (
        lcp.catalog_id IS NULL OR lcp.is_approved=false OR lcp.attribution IS NULL OR btrim(lcp.attribution)='' OR
        lcp.license_code IS NULL OR btrim(lcp.license_code)='' OR lcp.source_page_url IS NULL OR
        btrim(lcp.source_page_url)='' OR lcp.verified_at IS NULL OR lcp.webp IS NULL OR
        ((lcp.width < 1200 OR lcp.height < 675) AND NOT (
          lcs.metadata_json->>'registryKey'='struve-ossownitza'
          AND lcp.width = 920 AND lcp.height = 609
          AND lower(regexp_replace(btrim(lcp.license_code), '[ _]+', '-', 'g'))='proprietary-approved'
          AND lcp.source_url='https://whc.unesco.org/uploads/nominations/1187.pdf'
          AND lcp.source_page_url='https://whc.unesco.org/uploads/nominations/1187.pdf'
        ))
      )`,
);
const remaining = Number(remainingRows[0]?.count ?? 0);
console.log(JSON.stringify({ mode: apply ? "apply" : "preview", scanned: rows.length, approved, unresolved: unresolved.length, remaining, items: report }, null, 2));
if (requireAll && report.some((item) => item.status === "error")) process.exitCode = 2;
else if (requireAll && (unresolved.length || remaining > 0)) process.exitCode = 3;
