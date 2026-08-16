import { createHash } from "node:crypto";
import { lookup } from "node:dns/promises";
import { request as httpRequest } from "node:http";
import { request as httpsRequest } from "node:https";
import sharp from "sharp";
import { query, queryOne } from "../db.js";
import {
  isPhotoPublishable,
  isPublicIpAddress,
  validatePublicRemoteUrl,
} from "./contracts.js";

const MAX_WIDTH = 960;
const WEBP_QUALITY = 82;
const FETCH_TIMEOUT_MS = 30_000;
const MAX_SOURCE_BYTES = 10 * 1024 * 1024;
const MAX_REDIRECTS = 4;

export type StoredCatalogPhoto = {
  catalog_id: string;
  webp: Buffer;
  width: number;
  height: number;
  byte_size: number;
  content_hash: string;
  source_url: string | null;
  attribution: string | null;
  license_code: string | null;
  license_url: string | null;
  source_page_url: string | null;
  verified_at: Date | string | null;
  is_approved: boolean;
};

export type CatalogPhotoRights = {
  attribution: string;
  licenseCode: string;
  licenseUrl?: string | null;
  sourcePageUrl: string;
  verifiedAt: Date | string;
};

function hashBuffer(buf: Buffer): string {
  return createHash("sha256").update(buf).digest("hex").slice(0, 16);
}

async function resolvePublicAddress(url: URL): Promise<{ address: string; family: number }> {
  const records = await lookup(url.hostname, { all: true, verbatim: true });
  if (records.length === 0 || records.some((record) => !isPublicIpAddress(record.address))) {
    throw new Error(`Remote host resolves to a non-public address: ${url.hostname}`);
  }
  return records[0]!;
}

type PinnedResponse = { status: number; location: string | null; body: Buffer | null };

async function requestPinnedImage(url: URL, timeoutMs: number): Promise<PinnedResponse> {
  const resolved = await resolvePublicAddress(url);
  return new Promise((resolve, reject) => {
    const requester = url.protocol === "https:" ? httpsRequest : httpRequest;
    const request = requester({
      hostname: resolved.address,
      family: resolved.family,
      port: url.port || undefined,
      path: `${url.pathname}${url.search}`,
      method: "GET",
      servername: url.hostname,
      headers: { Host: url.host, "User-Agent": "VandroukaCatalogBot/1.0", Accept: "image/*" },
    }, (response) => {
      const status = response.statusCode ?? 0;
      if (status >= 300 && status < 400) {
        const location = Array.isArray(response.headers.location)
          ? response.headers.location[0] ?? null
          : response.headers.location ?? null;
        response.resume();
        resolve({ status, location, body: null });
        return;
      }
      if (status < 200 || status >= 300) {
        response.resume();
        reject(new Error(`HTTP ${status} for ${url.toString()}`));
        return;
      }
      const contentTypeRaw = response.headers["content-type"];
      const contentType = (Array.isArray(contentTypeRaw) ? contentTypeRaw[0] : contentTypeRaw)
        ?.split(";", 1)[0]?.trim().toLowerCase();
      if (!contentType?.startsWith("image/")) {
        response.resume();
        reject(new Error("Remote response is not an image"));
        return;
      }
      const lengthRaw = response.headers["content-length"];
      const declared = Number(Array.isArray(lengthRaw) ? lengthRaw[0] : lengthRaw ?? 0);
      if (Number.isFinite(declared) && declared > MAX_SOURCE_BYTES) {
        response.destroy(new Error("Image exceeds size limit"));
        reject(new Error("Image exceeds size limit"));
        return;
      }
      const chunks: Buffer[] = [];
      let size = 0;
      response.on("data", (chunk: Buffer) => {
        size += chunk.length;
        if (size > MAX_SOURCE_BYTES) {
          response.destroy(new Error("Image exceeds size limit"));
          return;
        }
        chunks.push(chunk);
      });
      response.on("end", () => resolve({ status, location: null, body: Buffer.concat(chunks, size) }));
      response.on("error", reject);
    });
    request.setTimeout(Math.max(1, timeoutMs), () => request.destroy(new Error("Image provider timeout")));
    request.on("error", reject);
    request.end();
  });
}

async function downloadSource(rawUrl: string): Promise<Buffer> {
  let url = validatePublicRemoteUrl(rawUrl);
  const deadline = Date.now() + FETCH_TIMEOUT_MS;
  for (let redirects = 0; redirects <= MAX_REDIRECTS; redirects += 1) {
    const remaining = deadline - Date.now();
    if (remaining <= 0) throw new Error("Image provider timeout");
    const response = await requestPinnedImage(url, remaining);
    if (response.status >= 300 && response.status < 400) {
      if (redirects === MAX_REDIRECTS) throw new Error("Too many image redirects");
      const location = response.location;
      if (!location) throw new Error("Image redirect is missing Location");
      url = validatePublicRemoteUrl(new URL(location, url).toString());
      continue;
    }
    if (!response.body?.length) throw new Error("Image response is empty");
    return response.body;
  }
  throw new Error("Too many image redirects");
}

async function encodeWebp(input: Buffer): Promise<{ webp: Buffer; width: number; height: number }> {
  const { data, info } = await sharp(input)
    .rotate()
    .resize({ width: MAX_WIDTH, withoutEnlargement: true })
    .webp({ quality: WEBP_QUALITY })
    .toBuffer({ resolveWithObject: true });

  return { webp: data, width: info.width, height: info.height };
}

export async function getStoredCatalogPhoto(catalogId: string): Promise<StoredCatalogPhoto | null> {
  const row = await queryOne<{
    catalog_id: string;
    webp: Buffer;
    width: number;
    height: number;
    byte_size: number;
    content_hash: string;
    source_url: string | null;
    attribution: string | null;
    license_code: string | null;
    license_url: string | null;
    source_page_url: string | null;
    verified_at: Date | string | null;
    is_approved: boolean;
  }>(
    `SELECT catalog_id, webp, width, height, byte_size, content_hash, source_url,
            attribution, license_code, license_url, source_page_url, verified_at, is_approved
     FROM location_catalog_photos WHERE catalog_id = $1`,
    [catalogId]
  );
  if (!row) return null;
  if (!isPhotoPublishable({
    approved: row.is_approved,
    attribution: row.attribution,
    licenseCode: row.license_code,
    sourceUrl: row.source_page_url,
    verifiedAt: row.verified_at,
  })) return null;
  return row;
}

export type CatalogPhotoProbe = {
  webp: Buffer;
  width: number;
  height: number;
  byteSize: number;
  contentHash: string;
};

/**
 * Downloads and normalizes a remote catalog photo using the exact same network,
 * SSRF, size, redirect and Sharp/WebP pipeline as the real DB importer, but
 * performs no database write. Used by one-shot import QA before touching catalog data.
 */
export async function probeCatalogPhotoFromUrl(sourceUrl: string): Promise<CatalogPhotoProbe> {
  const trimmed = sourceUrl.trim();
  validatePublicRemoteUrl(trimmed);
  const raw = await downloadSource(trimmed);
  const { webp, width, height } = await encodeWebp(raw);
  return {
    webp,
    width,
    height,
    byteSize: webp.length,
    contentHash: hashBuffer(webp),
  };
}

async function upsertCatalogPhotoWebp(
  catalogId: string,
  webp: Buffer,
  width: number,
  height: number,
  sourceUrl: string,
  rights: CatalogPhotoRights,
): Promise<boolean> {
  const contentHash = hashBuffer(webp);
  // Insert through an atomic SELECT from the FK parent table. This guarantees
  // that we never attempt to create a photo row for a catalog id that is no
  // longer present between parent resolution and the write.
  const rows = await query<{ catalog_id: string }>(
    `INSERT INTO location_catalog_photos (
       catalog_id, webp, width, height, byte_size, content_hash, source_url, updated_at,
       attribution, license_code, license_url, source_page_url, verified_at, is_approved
     )
     SELECT lc.id, $2, $3, $4, $5, $6, $7, now(), $8, $9, $10, $11, $12, true
     FROM location_catalog lc
     WHERE lc.id = $1
     ON CONFLICT (catalog_id) DO UPDATE SET
       webp = EXCLUDED.webp,
       width = EXCLUDED.width,
       height = EXCLUDED.height,
       byte_size = EXCLUDED.byte_size,
       content_hash = EXCLUDED.content_hash,
       source_url = EXCLUDED.source_url,
       attribution = EXCLUDED.attribution,
       license_code = EXCLUDED.license_code,
       license_url = EXCLUDED.license_url,
       source_page_url = EXCLUDED.source_page_url,
       verified_at = EXCLUDED.verified_at,
       is_approved = true,
       updated_at = now()
     WHERE location_catalog_photos.content_hash IS DISTINCT FROM EXCLUDED.content_hash
        OR location_catalog_photos.attribution IS DISTINCT FROM EXCLUDED.attribution
        OR location_catalog_photos.license_code IS DISTINCT FROM EXCLUDED.license_code
        OR location_catalog_photos.source_page_url IS DISTINCT FROM EXCLUDED.source_page_url
     RETURNING catalog_id`,
    [catalogId, webp, width, height, webp.length, contentHash, sourceUrl,
      rights.attribution.trim(), rights.licenseCode.trim(), rights.licenseUrl?.trim() || null,
      rights.sourcePageUrl.trim(), new Date(rights.verifiedAt)],
  );
  // ON CONFLICT ... DO UPDATE ... WHERE may legitimately return no row when
  // the existing binary/rights payload is already identical. Confirm that the
  // photo exists before treating that as a missing parent.
  if (rows.length > 0) return true;
  const existing = await queryOne<{ catalog_id: string }>(
    `SELECT catalog_id FROM location_catalog_photos WHERE catalog_id = $1`,
    [catalogId],
  );
  return Boolean(existing);
}

function photoRightsArePublishable(rights: CatalogPhotoRights): boolean {
  return isPhotoPublishable({
    approved: true,
    attribution: rights.attribution,
    licenseCode: rights.licenseCode,
    sourceUrl: rights.sourcePageUrl,
    verifiedAt: rights.verifiedAt,
  });
}

export async function importCatalogPhotoFromWebp(
  catalogId: string,
  webp: Buffer,
  sourceUrl: string,
  rights: CatalogPhotoRights,
): Promise<boolean> {
  const trimmed = sourceUrl.trim();
  if (!photoRightsArePublishable(rights)) return false;
  try {
    validatePublicRemoteUrl(trimmed);
    if (!webp.length || webp.length > MAX_SOURCE_BYTES) throw new Error("Stored snapshot photo has an invalid size");
    const metadata = await sharp(webp).metadata();
    if (metadata.format !== "webp" || !metadata.width || !metadata.height) {
      throw new Error("Stored snapshot photo is not a valid WebP image");
    }
    return await upsertCatalogPhotoWebp(catalogId, webp, metadata.width, metadata.height, trimmed, rights);
  } catch (err) {
    console.warn(`[catalog-photos] snapshot import failed for ${catalogId}:`, err instanceof Error ? err.message : err);
    return false;
  }
}

export async function importCatalogPhotoFromUrl(
  catalogId: string,
  sourceUrl: string,
  rights: CatalogPhotoRights,
): Promise<boolean> {
  const trimmed = sourceUrl.trim();
  if (!photoRightsArePublishable(rights)) return false;

  try {
    validatePublicRemoteUrl(trimmed);
    const raw = await downloadSource(trimmed);
    const { webp, width, height } = await encodeWebp(raw);
    return await upsertCatalogPhotoWebp(catalogId, webp, width, height, trimmed, rights);
  } catch (err) {
    console.warn(
      `[catalog-photos] import failed for ${catalogId}:`,
      err instanceof Error ? err.message : err
    );
    return false;
  }
}

export async function syncMissingCatalogPhotos(options?: {
  limit?: number;
  concurrency?: number;
}): Promise<{ imported: number; skipped: number; failed: number }> {
  const limit = Math.max(1, options?.limit ?? 200);
  const concurrency = Math.max(1, Math.min(options?.concurrency ?? 4, 8));

  const rows = await query<{
    id: string;
    image: string;
    photo_attribution: string;
    photo_license_code: string;
    photo_license_url: string | null;
    photo_source_url: string;
    photo_verified_at: Date | string;
  }>(
    `SELECT lc.id, lc.image, lc.photo_attribution, lc.photo_license_code, lc.photo_license_url,
            lc.photo_source_url, lc.photo_verified_at
     FROM location_catalog lc
     LEFT JOIN location_catalog_photos lcp ON lcp.catalog_id = lc.id
     WHERE lc.is_active = true
       AND lc.content_status = 'published'
       AND lcp.catalog_id IS NULL
       AND lc.image IS NOT NULL
       AND lc.image <> ''
       AND lc.image ILIKE 'http%'
       AND lc.photo_approved = true
       AND lc.photo_attribution IS NOT NULL
       AND lc.photo_license_code IS NOT NULL
       AND lc.photo_source_url IS NOT NULL
       AND lc.photo_verified_at IS NOT NULL
     ORDER BY lc.name ASC, lc.id ASC
     LIMIT $1`,
    [limit]
  );

  if (rows.length === 0) {
    return { imported: 0, skipped: 0, failed: 0 };
  }

  let imported = 0;
  let failed = 0;
  let index = 0;

  async function worker() {
    while (index < rows.length) {
      const row = rows[index]!;
      index += 1;
      const ok = await importCatalogPhotoFromUrl(row.id, row.image, {
        attribution: row.photo_attribution,
        licenseCode: row.photo_license_code,
        licenseUrl: row.photo_license_url,
        sourcePageUrl: row.photo_source_url,
        verifiedAt: row.photo_verified_at,
      });
      if (ok) imported += 1;
      else failed += 1;
    }
  }

  await Promise.all(Array.from({ length: Math.min(concurrency, rows.length) }, () => worker()));

  const skipped = rows.length - imported - failed;
  console.log(
    `[catalog-photos] sync batch: imported=${imported} failed=${failed} pending=${skipped}`
  );
  return { imported, skipped, failed };
}

export function catalogPhotoPublicPath(catalogId: string): string {
  return `/api/locations/catalog/${encodeURIComponent(catalogId)}/photo.webp`;
}
