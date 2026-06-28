import { createHash } from "node:crypto";
import sharp from "sharp";
import { query, queryOne } from "../db.js";

const MAX_WIDTH = 960;
const WEBP_QUALITY = 82;
const FETCH_TIMEOUT_MS = 30_000;

export type StoredCatalogPhoto = {
  catalog_id: string;
  webp: Buffer;
  width: number;
  height: number;
  byte_size: number;
  content_hash: string;
};

function hashBuffer(buf: Buffer): string {
  return createHash("sha256").update(buf).digest("hex").slice(0, 16);
}

async function downloadSource(url: string): Promise<Buffer> {
  const res = await fetch(url, {
    headers: { "User-Agent": "VandroukaCatalogBot/1.0" },
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    redirect: "follow",
  });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} for ${url}`);
  }
  return Buffer.from(await res.arrayBuffer());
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
  }>(
    `SELECT catalog_id, webp, width, height, byte_size, content_hash
     FROM location_catalog_photos WHERE catalog_id = $1`,
    [catalogId]
  );
  if (!row) return null;
  return row;
}

export async function importCatalogPhotoFromUrl(
  catalogId: string,
  sourceUrl: string
): Promise<boolean> {
  const trimmed = sourceUrl.trim();
  if (!trimmed || !/^https?:\/\//i.test(trimmed)) return false;

  try {
    const raw = await downloadSource(trimmed);
    const { webp, width, height } = await encodeWebp(raw);
    const contentHash = hashBuffer(webp);

    await query(
      `INSERT INTO location_catalog_photos (
         catalog_id, webp, width, height, byte_size, content_hash, source_url, updated_at
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, now())
       ON CONFLICT (catalog_id) DO UPDATE SET
         webp = EXCLUDED.webp,
         width = EXCLUDED.width,
         height = EXCLUDED.height,
         byte_size = EXCLUDED.byte_size,
         content_hash = EXCLUDED.content_hash,
         source_url = EXCLUDED.source_url,
         updated_at = now()
       WHERE location_catalog_photos.content_hash IS DISTINCT FROM EXCLUDED.content_hash`,
      [catalogId, webp, width, height, webp.length, contentHash, trimmed]
    );
    return true;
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

  const rows = await query<{ id: string; image: string }>(
    `SELECT lc.id, lc.image
     FROM location_catalog lc
     LEFT JOIN location_catalog_photos lcp ON lcp.catalog_id = lc.id
     WHERE lc.is_active = true
       AND lcp.catalog_id IS NULL
       AND lc.image IS NOT NULL
       AND lc.image <> ''
       AND lc.image ILIKE 'http%'
     ORDER BY lc.rating DESC, lc.name ASC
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
      const ok = await importCatalogPhotoFromUrl(row.id, row.image);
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
