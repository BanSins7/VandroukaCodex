import { query, queryOne } from "../db.js";
import { catalogPhotoPublicPath, importCatalogPhotoFromUrl, restoreLatestCatalogPhoto } from "./photos.js";
import { isAllowedPhotoLicense, validatePublicRemoteUrl } from "./contracts.js";

export type PhotoProvider = "wikimedia" | "openverse" | "pexels" | "unsplash";

export type PhotoCandidate = {
  id?: number;
  catalogId: string;
  provider: PhotoProvider;
  providerAssetId: string;
  title: string | null;
  sourcePageUrl: string;
  imageUrl: string;
  previewUrl: string | null;
  author: string | null;
  authorUrl: string | null;
  licenseCode: string | null;
  licenseUrl: string | null;
  attribution: string | null;
  width: number | null;
  height: number | null;
  score: number;
  rightsVerified: boolean;
  status?: "candidate" | "approved" | "rejected";
  verifiedAt?: string | null;
  metadata?: Record<string, unknown>;
};

type CatalogSearchRow = {
  id: string;
  name: string;
  name_ru: string | null;
  name_en: string | null;
  city: string | null;
  region: string | null;
  aliases: string[] | null;
};

const HTML_TAG_RE = /<[^>]+>/g;
function plain(value: unknown): string {
  return String(value ?? "")
    .replace(HTML_TAG_RE, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&#0*39;/gi, "'")
    .replace(/\s+/g, " ")
    .trim();
}

function safeUrl(raw: unknown): string | null {
  if (typeof raw !== "string" || !raw.trim()) return null;
  try { return validatePublicRemoteUrl(raw).toString(); } catch { return null; }
}

function normalizeLicense(raw: unknown): string | null {
  const value = plain(raw).toLowerCase().replace(/[ _]+/g, "-").replace(/^creative-commons-/, "cc-");
  const map: Array<[RegExp, string]> = [
    [/^(cc-)?zero(\s|-)1\.0$|^cc0(\s|-)1\.0$|^cc0$/, "cc0-1.0"],
    [/cc-by-sa-4\.0|attribution-sharealike-4\.0/, "cc-by-sa-4.0"],
    [/cc-by-sa-3\.0|attribution-sharealike-3\.0/, "cc-by-sa-3.0"],
    [/cc-by-sa-2\.0|attribution-sharealike-2\.0/, "cc-by-sa-2.0"],
    [/cc-by-4\.0|attribution-4\.0/, "cc-by-4.0"],
    [/cc-by-3\.0|attribution-3\.0/, "cc-by-3.0"],
    [/cc-by-2\.0|attribution-2\.0/, "cc-by-2.0"],
    [/public-domain|publicdomain|pdm/, "public-domain"],
  ];
  for (const [pattern, code] of map) if (pattern.test(value)) return code;
  return isAllowedPhotoLicense(value) ? value : null;
}

function licenseRequiresCreator(licenseCode: string | null): boolean {
  return Boolean(licenseCode && /^cc-by(?:-sa)?-/.test(licenseCode));
}

function candidateScore(input: {
  width?: number | null;
  height?: number | null;
  provider: PhotoProvider;
  title?: string | null;
  query: string;
  quality?: boolean;
}): number {
  let score = input.provider === "wikimedia" ? 4 : input.provider === "openverse" ? 3 : 2;
  const width = input.width ?? 0;
  const height = input.height ?? 0;
  if (width >= 2400) score += 2;
  else if (width >= 1600) score += 1.4;
  else if (width >= 1200) score += 0.7;
  if (width > height && height > 0) score += 1.2;
  if (input.quality) score += 1.5;
  const title = plain(input.title).toLowerCase();
  const tokens = input.query.toLowerCase().split(/\s+/).filter((token) => token.length >= 4);
  score += Math.min(2, tokens.filter((token) => title.includes(token)).length * 0.4);
  return Math.round(score * 1000) / 1000;
}

function buildQuery(row: CatalogSearchRow): string {
  return [row.name_ru || row.name, row.city, "Беларусь"].filter(Boolean).join(" ");
}

async function wikimediaCandidates(row: CatalogSearchRow, limit: number): Promise<PhotoCandidate[]> {
  const search = buildQuery(row);
  const params = new URLSearchParams({
    action: "query", format: "json", formatversion: "2", generator: "search",
    gsrsearch: search, gsrnamespace: "6", gsrlimit: String(Math.min(limit, 12)),
    prop: "imageinfo|info|categories", inprop: "url", iiprop: "url|size|extmetadata",
    iiurlwidth: "1600", iiextmetadatafilter: "Artist|Credit|LicenseShortName|LicenseUrl|AttributionRequired",
    cllimit: "50", origin: "*",
  });
  const response = await fetch(`https://commons.wikimedia.org/w/api.php?${params}`, {
    headers: { "user-agent": "BELTRIP-Catalog/2.0 (+https://beltripplanner.com)" },
    signal: AbortSignal.timeout(12_000),
  });
  if (!response.ok) throw new Error(`Wikimedia HTTP ${response.status}`);
  const payload = await response.json() as { query?: { pages?: Array<Record<string, any>> } };
  const result: PhotoCandidate[] = [];
  for (const page of payload.query?.pages ?? []) {
    const info = page.imageinfo?.[0];
    if (!info) continue;
    const metadata = info.extmetadata ?? {};
    const licenseCode = normalizeLicense(metadata.LicenseShortName?.value);
    const sourcePageUrl = safeUrl(page.fullurl);
    const imageUrl = safeUrl(info.thumburl || info.url);
    if (!sourcePageUrl || !imageUrl || !licenseCode) continue;
    const author = plain(metadata.Artist?.value || metadata.Credit?.value) || null;
    const licenseUrl = safeUrl(metadata.LicenseUrl?.value);
    if (licenseRequiresCreator(licenseCode) && !author) continue;
    const quality = (page.categories ?? []).some((category: { title?: string }) => /Quality images|Featured pictures|Valued images/i.test(category.title ?? ""));
    const title = plain(page.title).replace(/^File:/i, "") || null;
    result.push({
      catalogId: row.id, provider: "wikimedia", providerAssetId: String(page.pageid ?? page.title), title,
      sourcePageUrl, imageUrl, previewUrl: safeUrl(info.thumburl), author, authorUrl: null,
      licenseCode, licenseUrl, attribution: author ? `${author} · Wikimedia Commons` : "Wikimedia Commons",
      width: Number(info.width) || null, height: Number(info.height) || null,
      score: candidateScore({ width: info.width, height: info.height, provider: "wikimedia", title, query: search, quality }),
      rightsVerified: true, verifiedAt: new Date().toISOString(), metadata: { quality },
    });
  }
  return result;
}

function openverseLicense(item: Record<string, any>): { code: string | null; url: string | null } {
  const license = plain(item.license).toLowerCase();
  const version = plain(item.license_version).toLowerCase();
  const raw = license === "by" || license === "by-sa"
    ? `cc-${license}${version ? `-${version}` : ""}`
    : license === "cc0" ? (version ? `cc0-${version}` : "cc0")
      : license === "pdm" ? "public-domain"
        : [license, version].filter(Boolean).join("-");
  const code = normalizeLicense(raw);
  const url = safeUrl(item.license_url);
  return { code, url };
}

async function openverseCandidates(row: CatalogSearchRow, limit: number): Promise<PhotoCandidate[]> {
  const search = buildQuery(row);
  const params = new URLSearchParams({ q: search, page_size: String(Math.min(limit, 20)), mature: "false" });
  const response = await fetch(`https://api.openverse.org/v1/images/?${params}`, {
    headers: { "user-agent": "BELTRIP-Catalog/2.0 (+https://beltripplanner.com)" },
    signal: AbortSignal.timeout(12_000),
  });
  if (!response.ok) throw new Error(`Openverse HTTP ${response.status}`);
  const payload = await response.json() as { results?: Array<Record<string, any>> };
  const result: PhotoCandidate[] = [];
  for (const item of payload.results ?? []) {
    const sourcePageUrl = safeUrl(item.foreign_landing_url || item.detail_url);
    const imageUrl = safeUrl(item.url);
    const previewUrl = safeUrl(item.thumbnail);
    const { code: licenseCode, url: licenseUrl } = openverseLicense(item);
    if (!sourcePageUrl || !imageUrl || !licenseCode) continue;
    const author = plain(item.creator) || null;
    const title = plain(item.title) || null;
    result.push({
      catalogId: row.id, provider: "openverse", providerAssetId: String(item.id), title,
      sourcePageUrl, imageUrl, previewUrl, author, authorUrl: safeUrl(item.creator_url),
      licenseCode, licenseUrl, attribution: author ? `${author} · Openverse` : "Openverse",
      width: Number(item.width) || null, height: Number(item.height) || null,
      score: candidateScore({ width: Number(item.width), height: Number(item.height), provider: "openverse", title, query: search }),
      rightsVerified: false, verifiedAt: null, metadata: { source: item.source, provider: item.provider, approvalBlockedReason: "Openverse aggregates license metadata; verify the original source page and license before importing." },
    });
  }
  return result;
}

async function pexelsCandidates(row: CatalogSearchRow, limit: number): Promise<PhotoCandidate[]> {
  const key = process.env.PEXELS_API_KEY?.trim();
  if (!key) return [];
  const search = buildQuery(row);
  const params = new URLSearchParams({ query: search, per_page: String(Math.min(limit, 20)), orientation: "landscape", locale: "ru-RU" });
  const response = await fetch(`https://api.pexels.com/v1/search?${params}`, {
    headers: { Authorization: key, "user-agent": "BELTRIP-Catalog/2.0" }, signal: AbortSignal.timeout(12_000),
  });
  if (!response.ok) throw new Error(`Pexels HTTP ${response.status}`);
  const payload = await response.json() as { photos?: Array<Record<string, any>> };
  return (payload.photos ?? []).flatMap((item) => {
    const sourcePageUrl = safeUrl(item.url);
    const imageUrl = safeUrl(item.src?.large2x || item.src?.original || item.src?.large);
    if (!sourcePageUrl || !imageUrl) return [];
    const author = plain(item.photographer) || null;
    const title = plain(item.alt) || null;
    return [{
      catalogId: row.id, provider: "pexels" as const, providerAssetId: String(item.id), title,
      sourcePageUrl, imageUrl, previewUrl: safeUrl(item.src?.medium), author, authorUrl: safeUrl(item.photographer_url),
      licenseCode: "pexels-license", licenseUrl: "https://www.pexels.com/license/",
      attribution: author ? `Photo by ${author} on Pexels` : "Photo from Pexels",
      width: Number(item.width) || null, height: Number(item.height) || null,
      score: candidateScore({ width: Number(item.width), height: Number(item.height), provider: "pexels", title, query: search }),
      rightsVerified: true, verifiedAt: new Date().toISOString(), metadata: { providerLinkRecommended: true },
    }];
  });
}

async function unsplashCandidates(row: CatalogSearchRow, limit: number): Promise<PhotoCandidate[]> {
  const key = process.env.UNSPLASH_ACCESS_KEY?.trim();
  if (!key) return [];
  const search = buildQuery(row);
  const params = new URLSearchParams({ query: search, per_page: String(Math.min(limit, 20)), orientation: "landscape", content_filter: "high" });
  const response = await fetch(`https://api.unsplash.com/search/photos?${params}`, {
    headers: { Authorization: `Client-ID ${key}`, "Accept-Version": "v1", "user-agent": "BELTRIP-Catalog/2.0" }, signal: AbortSignal.timeout(12_000),
  });
  if (!response.ok) throw new Error(`Unsplash HTTP ${response.status}`);
  const payload = await response.json() as { results?: Array<Record<string, any>> };
  return (payload.results ?? []).flatMap((item) => {
    const sourcePageUrl = safeUrl(item.links?.html);
    const imageUrl = safeUrl(item.urls?.regular);
    if (!sourcePageUrl || !imageUrl) return [];
    const author = plain(item.user?.name) || null;
    const title = plain(item.alt_description || item.description) || null;
    return [{
      catalogId: row.id, provider: "unsplash" as const, providerAssetId: String(item.id), title,
      sourcePageUrl, imageUrl, previewUrl: safeUrl(item.urls?.small), author, authorUrl: safeUrl(item.user?.links?.html),
      licenseCode: null, licenseUrl: "https://unsplash.com/license", attribution: author ? `Photo by ${author} on Unsplash` : "Unsplash",
      width: Number(item.width) || null, height: Number(item.height) || null,
      score: candidateScore({ width: Number(item.width), height: Number(item.height), provider: "unsplash", title, query: search }),
      rightsVerified: false, verifiedAt: null,
      metadata: { approvalBlockedReason: "Unsplash API requires hotlinking; BELTRIP stored-photo publication needs a separate rights-reviewed import." },
    }];
  });
}

const PROVIDER_SEARCH: Record<PhotoProvider, (row: CatalogSearchRow, limit: number) => Promise<PhotoCandidate[]>> = {
  wikimedia: wikimediaCandidates,
  openverse: openverseCandidates,
  pexels: pexelsCandidates,
  unsplash: unsplashCandidates,
};

export async function searchAndStorePhotoCandidates(
  catalogId: string,
  options: { providers?: PhotoProvider[]; perProvider?: number } = {},
): Promise<{ candidates: PhotoCandidate[]; warnings: string[] }> {
  const row = await queryOne<CatalogSearchRow>(
    `SELECT id,name,name_ru,name_en,city,region,aliases FROM public.location_catalog WHERE id=$1`, [catalogId],
  );
  if (!row) throw new Error("Catalog location not found");
  const providers = options.providers?.length ? options.providers : (["wikimedia", "openverse", "pexels", "unsplash"] as PhotoProvider[]);
  const perProvider = Math.min(Math.max(options.perProvider ?? 8, 1), 20);
  const warnings: string[] = [];
  const discovered: PhotoCandidate[] = [];
  const searched = await Promise.allSettled(providers.map(async (provider) => ({
    provider,
    items: await PROVIDER_SEARCH[provider](row, perProvider),
  })));
  searched.forEach((result, index) => {
    const provider = providers[index]!;
    if (result.status === "fulfilled") discovered.push(...result.value.items);
    else warnings.push(`${provider}: ${result.reason instanceof Error ? result.reason.message : String(result.reason)}`);
  });
  discovered.sort((a, b) => b.score - a.score);
  for (const candidate of discovered) {
    await query(
      `INSERT INTO public.location_catalog_photo_candidates (
         catalog_id,provider,provider_asset_id,title,source_page_url,image_url,preview_url,
         author,author_url,license_code,license_url,attribution,width,height,score,rights_verified,
         verified_at,metadata_json,updated_at
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18::jsonb,now())
       ON CONFLICT (catalog_id,provider,provider_asset_id) DO UPDATE SET
         title=EXCLUDED.title,source_page_url=EXCLUDED.source_page_url,image_url=EXCLUDED.image_url,
         preview_url=EXCLUDED.preview_url,author=EXCLUDED.author,author_url=EXCLUDED.author_url,
         license_code=EXCLUDED.license_code,license_url=EXCLUDED.license_url,attribution=EXCLUDED.attribution,
         width=EXCLUDED.width,height=EXCLUDED.height,score=EXCLUDED.score,rights_verified=EXCLUDED.rights_verified,
         verified_at=EXCLUDED.verified_at,metadata_json=EXCLUDED.metadata_json,updated_at=now()`,
      [candidate.catalogId,candidate.provider,candidate.providerAssetId,candidate.title,candidate.sourcePageUrl,candidate.imageUrl,
        candidate.previewUrl,candidate.author,candidate.authorUrl,candidate.licenseCode,candidate.licenseUrl,candidate.attribution,
        candidate.width,candidate.height,candidate.score,candidate.rightsVerified,candidate.verifiedAt ?? null,JSON.stringify(candidate.metadata ?? {})],
    );
  }
  return { candidates: await listPhotoCandidates(catalogId), warnings };
}

export async function listPhotoCandidates(catalogId: string): Promise<PhotoCandidate[]> {
  const rows = await query<Record<string, any>>(
    `SELECT id,catalog_id,provider,provider_asset_id,title,source_page_url,image_url,preview_url,
            author,author_url,license_code,license_url,attribution,width,height,score::float8 AS score,
            rights_verified,status,verified_at,metadata_json
     FROM public.location_catalog_photo_candidates WHERE catalog_id=$1
     ORDER BY CASE status WHEN 'approved' THEN 0 WHEN 'candidate' THEN 1 ELSE 2 END, score DESC, id DESC LIMIT 80`, [catalogId],
  );
  return rows.map((row) => ({
    id: Number(row.id), catalogId: row.catalog_id, provider: row.provider, providerAssetId: row.provider_asset_id,
    title: row.title, sourcePageUrl: row.source_page_url, imageUrl: row.image_url, previewUrl: row.preview_url,
    author: row.author, authorUrl: row.author_url, licenseCode: row.license_code, licenseUrl: row.license_url,
    attribution: row.attribution, width: row.width, height: row.height, score: Number(row.score ?? 0),
    rightsVerified: Boolean(row.rights_verified), status: row.status, verifiedAt: row.verified_at ? new Date(row.verified_at).toISOString() : null,
    metadata: row.metadata_json ?? {},
  }));
}

export async function setPhotoCandidateStatus(catalogId: string, candidateId: number, status: "candidate" | "rejected"): Promise<void> {
  const rows = await query<{ id: number }>(
    `UPDATE public.location_catalog_photo_candidates SET status=$3,updated_at=now() WHERE catalog_id=$1 AND id=$2 RETURNING id`,
    [catalogId, candidateId, status],
  );
  if (!rows.length) throw new Error("Photo candidate not found");
}

export async function approvePhotoCandidate(catalogId: string, candidateId: number, options: { confirmRights?: boolean } = {}): Promise<void> {
  const candidate = await queryOne<Record<string, any>>(
    `SELECT * FROM public.location_catalog_photo_candidates WHERE catalog_id=$1 AND id=$2`, [catalogId, candidateId],
  );
  if (!candidate) throw new Error("Photo candidate not found");
  if (candidate.provider === "unsplash") {
    throw new Error("Unsplash API candidate cannot be copied into stored media because the API requires hotlinking");
  }
  if (candidate.provider === "openverse" && !candidate.rights_verified) {
    if (!options.confirmRights) {
      throw new Error("Openverse candidate requires manual verification of the original source page and license");
    }
    if (!candidate.license_code || !candidate.attribution || !candidate.source_page_url || !isAllowedPhotoLicense(candidate.license_code)) {
      throw new Error("Openverse candidate is missing the metadata required for rights confirmation");
    }
    if (licenseRequiresCreator(candidate.license_code) && !candidate.author) {
      throw new Error("Openverse CC BY/CC BY-SA candidate is missing the creator required for attribution");
    }
    const verifiedAt = new Date();
    await query(
      `UPDATE public.location_catalog_photo_candidates SET rights_verified=true,verified_at=$3,updated_at=now() WHERE catalog_id=$1 AND id=$2`,
      [catalogId, candidateId, verifiedAt],
    );
    candidate.rights_verified = true;
    candidate.verified_at = verifiedAt;
  }
  if (!candidate.rights_verified || !candidate.license_code || !candidate.attribution || !candidate.verified_at) {
    throw new Error("Photo rights are not verified; this candidate cannot be published automatically");
  }
  if (!isAllowedPhotoLicense(candidate.license_code)) throw new Error("Photo license is not allowed");
  const ok = await importCatalogPhotoFromUrl(catalogId, candidate.image_url, {
    attribution: candidate.attribution,
    licenseCode: candidate.license_code,
    licenseUrl: candidate.license_url,
    sourcePageUrl: candidate.source_page_url,
    verifiedAt: candidate.verified_at,
  }, { archiveReason: `candidate:${candidate.id}`, replacedByCandidateId: Number(candidate.id) });
  if (!ok) throw new Error("Photo download/import failed");
  await query(
    `UPDATE public.location_catalog_photo_candidates SET status=CASE WHEN id=$2 THEN 'approved' WHEN status='approved' THEN 'candidate' ELSE status END,updated_at=now()
     WHERE catalog_id=$1`, [catalogId, candidateId],
  );
  await query(
    `UPDATE public.location_catalog SET
       image=$2,photo_source_url=$3,photo_attribution=$4,photo_license_code=$5,photo_license_url=$6,
       photo_verified_at=$7,photo_approved=true
     WHERE id=$1`,
    [catalogId, catalogPhotoPublicPath(catalogId), candidate.source_page_url, candidate.attribution, candidate.license_code, candidate.license_url, candidate.verified_at],
  );
}

export async function rollbackCatalogPhoto(catalogId: string): Promise<boolean> {
  const restored = await restoreLatestCatalogPhoto(catalogId);
  if (!restored) return false;
  const stored = await queryOne<{ source_page_url: string | null }>(
    `SELECT source_page_url FROM public.location_catalog_photos WHERE catalog_id=$1`, [catalogId],
  );
  await query(
    `UPDATE public.location_catalog_photo_candidates SET
       status=CASE
         WHEN $2::text IS NOT NULL AND source_page_url=$2 THEN 'approved'
         WHEN status='approved' THEN 'candidate'
         ELSE status
       END,
       updated_at=now()
     WHERE catalog_id=$1`,
    [catalogId, stored?.source_page_url ?? null],
  );
  return true;
}
