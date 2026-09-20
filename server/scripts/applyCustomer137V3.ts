import "../src/env.js";
import pg from "pg";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createHash, randomUUID } from "node:crypto";
import sharp from "sharp";

const { Pool } = pg;

type ReleaseItem = {
  num: string;
  catalog_id: string;
  name_ru: string;
  description_ru: string;
  category: string;
  source_category: string | null;
  theme_tags: string[];
  protected_area_tags: string[];
  aliases: string[];
  unesco_status: string | null;
  city: string | null;
  region: string | null;
  address: string | null;
  lat: number | null;
  lng: number | null;
  contact_website: string | null;
  contact_email: string | null;
  contact_phone: string | null;
  working_hours: string | null;
  source_urls: string[];
  notes: string | null;
  publication_mode: "public" | "draft" | "archive-duplicate";
  alesya_enabled: boolean;
  rag_target: boolean;
  merge_into: string | null;
  identity_locked: boolean;
  restricted_access: boolean;
};

type PhotoMapItem = { filename: string; catalog_id: string };

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const assetsDir = path.join(__dirname, "customer137-v3");

const releasePath = process.argv[2] ?? path.join(assetsDir, "catalog_release_137.json");
const photoMapPath = process.argv[3] ?? path.join(assetsDir, "photo_map_137.json");
const photosRoot = process.argv[4] ?? path.join(assetsDir, "photos");

const release = JSON.parse(fs.readFileSync(releasePath, "utf8"));
const items: ReleaseItem[] = release.items;
const photoMapRaw = JSON.parse(fs.readFileSync(photoMapPath, "utf8"));
const photoMap: PhotoMapItem[] = photoMapRaw.items;

if (!Array.isArray(items) || items.length !== 137) throw new Error(`Expected 137 release items, got ${items?.length}`);
if (!Array.isArray(photoMap) || photoMap.length !== 137) throw new Error(`Expected 137 photo mappings, got ${photoMap?.length}`);

const ids = items.map((x) => x.catalog_id);
if (new Set(ids).size !== 137) throw new Error("Duplicate catalog_id in release data.");

const publicItems = items.filter((x) => x.publication_mode === "public");
const draftItems = items.filter((x) => x.publication_mode === "draft");
const archivedItems = items.filter((x) => x.publication_mode === "archive-duplicate");

if (publicItems.length !== 107 || draftItems.length !== 29 || archivedItems.length !== 1) {
  throw new Error(`Release policy mismatch: public=${publicItems.length} draft=${draftItems.length} archived=${archivedItems.length}`);
}

const pool = new Pool({ connectionString: process.env.DATABASE_URL });

const PUBLIC_TOURIST_PLACE_SQL = `NOT (
  lower(COALESCE(lc.name_ru, lc.name, '')) ~
    '(университет|академи[яи]|институт|факультет|колледж|школ[аы]|гимнази|лицей|больниц|поликлиник|рнпц|медицинск(ий|ая|ое)[[:space:]]+центр|центр[[:space:]]+хирург|роддом|диспансер|амбулатор|university|academy|faculty|college|hospital|polyclinic|clinic|medical[[:space:]]+center)'
  AND lower(COALESCE(lc.name_ru, lc.name, '')) !~
    '(музей|галере|экспозиц|мемориал|памятник|museum|gallery|memorial)'
)`;

const PUBLIC_TOURIST_CANONICAL_SQL = `(${PUBLIC_TOURIST_PLACE_SQL})
  AND NOT EXISTS (
    SELECT 1
    FROM location_catalog duplicate
    WHERE duplicate.is_active = true
      AND duplicate.content_status = 'published'
      AND duplicate.id < lc.id
      AND lower(regexp_replace(COALESCE(NULLIF(duplicate.name_ru, ''), duplicate.name), '[^[:alnum:]]+', '', 'g')) =
          lower(regexp_replace(COALESCE(NULLIF(lc.name_ru, ''), lc.name), '[^[:alnum:]]+', '', 'g'))
      AND round(duplicate.lat, 4) = round(lc.lat, 4)
      AND round(duplicate.lng, 4) = round(lc.lng, 4)
  )`;

const PUBLISHABLE_PHOTO_SQL = `(lcp.catalog_id IS NOT NULL
  AND lcp.is_approved = true
  AND lcp.attribution IS NOT NULL AND btrim(lcp.attribution) <> ''
  AND lower(regexp_replace(btrim(lcp.license_code), '[ _]+', '-', 'g')) = ANY(ARRAY[
    'cc0','cc0-1.0','cc-by-2.0','cc-by-3.0','cc-by-4.0',
    'cc-by-sa-2.0','cc-by-sa-3.0','cc-by-sa-4.0',
    'public-domain','pexels-license','proprietary-approved'
  ]::text[])
  AND lcp.source_page_url IS NOT NULL AND btrim(lcp.source_page_url) <> ''
  AND lcp.source_page_url ~* '^https?://'
  AND lcp.verified_at IS NOT NULL)`;

function validBelarus(lat: number, lng: number) {
  return Number.isFinite(lat) && Number.isFinite(lng)
    && lat >= 51.2 && lat <= 56.3
    && lng >= 23.1 && lng <= 32.8;
}

function validHttpUrl(value: unknown): string | null {
  const raw = String(value ?? "").trim();
  if (!raw) return null;
  try {
    const u = new URL(raw);
    if (u.protocol !== "http:" && u.protocol !== "https:") return null;
    return u.toString();
  } catch {
    return null;
  }
}

function sourceName(url: string): string {
  try {
    const host = new URL(url).hostname.replace(/^www\./i, "");
    if (host === "planetabelarus.by") return "Planet Belarus";
    return host;
  } catch {
    return "Customer enrichment";
  }
}

function sourceType(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./i, "") === "planetabelarus.by"
      ? "reference"
      : "customer-enrichment";
  } catch {
    return "customer-enrichment";
  }
}

function hashBuffer(buf: Buffer): string {
  return createHash("sha256").update(buf).digest("hex").slice(0, 16);
}

async function encodePhoto(filePath: string) {
  const raw = fs.readFileSync(filePath);
  const base = sharp(raw).rotate();
  const meta = await base.metadata();
  if (!meta.width || !meta.height) throw new Error(`Cannot read dimensions: ${filePath}`);

  const maxSide = Math.max(meta.width, meta.height);
  const minSide = Math.min(meta.width, meta.height);

  let scale = 1;
  if (maxSide > 1800) scale = 1800 / maxSide;

  const scaledMax = maxSide * scale;
  const scaledMin = minSide * scale;
  if (scaledMax < 600 || scaledMin < 400) {
    scale = Math.max(scale, 600 / maxSide, 400 / minSide);
  }

  const width = Math.max(1, Math.round(meta.width * scale));
  const height = Math.max(1, Math.round(meta.height * scale));

  const webp = await sharp(raw)
    .rotate()
    .resize(width, height, { fit: "fill", withoutEnlargement: false })
    .webp({ quality: 86 })
    .toBuffer();

  const outMeta = await sharp(webp).metadata();
  if (!outMeta.width || !outMeta.height) throw new Error(`Encoded photo has no dimensions: ${filePath}`);

  if (Math.max(outMeta.width, outMeta.height) < 600 || Math.min(outMeta.width, outMeta.height) < 400) {
    throw new Error(`Encoded photo is too small: ${filePath} -> ${outMeta.width}x${outMeta.height}`);
  }

  return {
    webp,
    width: outMeta.width,
    height: outMeta.height,
    byteSize: webp.length,
    hash: hashBuffer(webp),
  };
}

async function archiveCurrentPhoto(client: pg.PoolClient, catalogId: string, reason: string) {
  const parent = await client.query(
    `SELECT id,image,photo_source_url,photo_attribution,photo_license_code,photo_license_url,
            photo_verified_at,photo_approved
     FROM public.location_catalog WHERE id=$1 FOR UPDATE`,
    [catalogId]
  );
  const p = parent.rows[0];
  if (!p) throw new Error(`Missing catalog parent for photo: ${catalogId}`);

  const current = await client.query(
    `SELECT catalog_id,webp,width,height,byte_size,content_hash,source_url,attribution,license_code,
            license_url,source_page_url,verified_at,is_approved
     FROM public.location_catalog_photos WHERE catalog_id=$1 FOR UPDATE`,
    [catalogId]
  );
  const c = current.rows[0];
  if (!c) return;

  await client.query(
    `INSERT INTO public.location_catalog_photo_history (
       catalog_id,had_stored_photo,webp,width,height,byte_size,content_hash,source_url,attribution,license_code,
       license_url,source_page_url,verified_at,is_approved,
       legacy_image,legacy_photo_source_url,legacy_photo_attribution,legacy_photo_license_code,
       legacy_photo_license_url,legacy_photo_verified_at,legacy_photo_approved,archived_reason
     ) VALUES (
       $1,true,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,
       $14,$15,$16,$17,$18,$19,$20,$21
     )`,
    [
      catalogId, c.webp, c.width, c.height, c.byte_size, c.content_hash, c.source_url,
      c.attribution, c.license_code, c.license_url, c.source_page_url, c.verified_at, c.is_approved,
      p.image ?? "", p.photo_source_url, p.photo_attribution, p.photo_license_code,
      p.photo_license_url, p.photo_verified_at, Boolean(p.photo_approved), reason
    ]
  );
}

async function upsertCustomerPhoto(
  client: pg.PoolClient,
  catalogId: string,
  filename: string,
  encoded: Awaited<ReturnType<typeof encodePhoto>>
) {
  const current = await client.query(
    `SELECT content_hash,source_url,source_page_url
     FROM public.location_catalog_photos WHERE catalog_id=$1 FOR UPDATE`,
    [catalogId]
  );

  const existing = current.rows[0];
  if (existing && existing.content_hash !== encoded.hash) {
    await archiveCurrentPhoto(client, catalogId, "customer-137-release-v3");
  }

  const provenance =
    validHttpUrl(existing?.source_page_url)
    || validHttpUrl(existing?.source_url)
    || "https://beltripplanner.com/";

  const attribution = "Фото предоставлено заказчиком проекта; право публикации подтверждено заказчиком";
  const sourceUrl = `customer-upload://${encodeURIComponent(filename)}`;

  await client.query(
    `INSERT INTO public.location_catalog_photos (
       catalog_id,webp,width,height,byte_size,content_hash,source_url,updated_at,
       attribution,license_code,license_url,source_page_url,verified_at,is_approved
     ) VALUES ($1,$2,$3,$4,$5,$6,$7,now(),$8,'proprietary-approved',NULL,$9,now(),true)
     ON CONFLICT (catalog_id) DO UPDATE SET
       webp=EXCLUDED.webp,
       width=EXCLUDED.width,
       height=EXCLUDED.height,
       byte_size=EXCLUDED.byte_size,
       content_hash=EXCLUDED.content_hash,
       source_url=EXCLUDED.source_url,
       attribution=EXCLUDED.attribution,
       license_code=EXCLUDED.license_code,
       license_url=EXCLUDED.license_url,
       source_page_url=EXCLUDED.source_page_url,
       verified_at=EXCLUDED.verified_at,
       is_approved=true,
       updated_at=now()`,
    [
      catalogId, encoded.webp, encoded.width, encoded.height, encoded.byteSize,
      encoded.hash, sourceUrl, attribution, provenance
    ]
  );

  await client.query(
    `UPDATE public.location_catalog
     SET
       photo_source_url=$2,
       photo_attribution=$3,
       photo_license_code='proprietary-approved',
       photo_license_url=NULL,
       photo_verified_at=now(),
       photo_approved=true
     WHERE id=$1`,
    [catalogId, provenance, attribution]
  );
}

async function insertSource(client: pg.PoolClient, item: ReleaseItem, url: string, runId: string) {
  const clean = validHttpUrl(url);
  if (!clean) return;

  await client.query(
    `INSERT INTO public.location_catalog_sources
      (catalog_id,source_name,source_url,source_type,fetched_at,verified_at,is_primary,metadata_json,import_run_id,updated_at)
     VALUES ($1,$2,$3,$4,now(),now(),$5,$6::jsonb,$7,now())
     ON CONFLICT (catalog_id,source_url)
     DO UPDATE SET
       source_name=EXCLUDED.source_name,
       source_type=EXCLUDED.source_type,
       fetched_at=EXCLUDED.fetched_at,
       verified_at=EXCLUDED.verified_at,
       is_primary=EXCLUDED.is_primary,
       metadata_json=EXCLUDED.metadata_json,
       import_run_id=EXCLUDED.import_run_id,
       updated_at=now()`,
    [
      item.catalog_id,
      sourceName(clean),
      clean,
      sourceType(clean),
      sourceType(clean) !== "reference",
      JSON.stringify({
        release: "customer-137-v3",
        source_num: item.num,
        publication_mode: item.publication_mode,
        identity_locked: item.identity_locked,
        restricted_access: item.restricted_access,
        notes: item.notes ?? null
      }),
      runId
    ]
  );
}

async function updateNormalCard(client: pg.PoolClient, item: ReleaseItem) {
  const isPublic = item.publication_mode === "public";
  const status = isPublic ? "published" : "draft";
  const active = isPublic;
  const alesya = isPublic && item.alesya_enabled;

  await client.query(
    `UPDATE public.location_catalog
     SET
       name=$2,
       name_ru=$2,
       description=$3,
       description_ru=$3,
       category=$4,
       source_category=COALESCE(NULLIF($5,''),source_category),
       city=COALESCE(NULLIF($6,''),city),
       region=COALESCE(NULLIF($7,''),region),
       address=COALESCE(NULLIF($8,''),address),
       lat=COALESCE($9::numeric,lat),
       lng=COALESCE($10::numeric,lng),
       contact_website=COALESCE(NULLIF($11,''),contact_website),
       contact_email=COALESCE(NULLIF($12,''),contact_email),
       contact_phone=COALESCE(NULLIF($13,''),contact_phone),
       working_hours=COALESCE(NULLIF($14,''),working_hours),
       theme_tags=ARRAY(
         SELECT DISTINCT x
         FROM unnest(COALESCE(theme_tags,ARRAY[]::text[]) || $15::text[]) x
         WHERE btrim(x) <> ''
         ORDER BY x
       ),
       aliases=ARRAY(
         SELECT DISTINCT x
         FROM unnest(COALESCE(aliases,ARRAY[]::text[]) || $16::text[]) x
         WHERE btrim(x) <> ''
         ORDER BY x
       ),
       protected_area_tags=ARRAY(
         SELECT DISTINCT x
         FROM unnest(COALESCE(protected_area_tags,ARRAY[]::text[]) || $17::text[]) x
         WHERE btrim(x) <> ''
         ORDER BY x
       ),
       unesco_status=COALESCE(NULLIF($18,''),unesco_status),
       source_url=COALESCE(NULLIF($19,''),source_url),
       source_reference=$20,
       source_fetched_at=now(),
       source_verified_at=now(),
       last_verified_at=now(),
       stale_after=now()+interval '180 days',
       is_active=$21,
       content_status=$22,
       alesya_enabled=$23,
       taxonomy_verified_at=now(),
       moderated_by='customer-137-release-v3',
       moderated_at=now(),
       rag_status='pending',
       rag_indexed_at=NULL
     WHERE id=$1`,
    [
      item.catalog_id,
      item.name_ru,
      item.description_ru,
      item.category,
      item.source_category,
      item.city,
      item.region,
      item.address,
      item.lat,
      item.lng,
      item.contact_website,
      item.contact_email,
      item.contact_phone,
      item.working_hours,
      item.theme_tags ?? [],
      item.aliases ?? [],
      item.protected_area_tags ?? [],
      item.unesco_status,
      item.source_urls?.[0] ?? null,
      [
        `customer-137-release-v3:${item.publication_mode}`,
        item.restricted_access ? "restricted_access=true" : "",
        item.notes ?? ""
      ].filter(Boolean).join(" | "),
      active,
      status,
      alesya
    ]
  );
}

async function lockIdentityDraft(client: pg.PoolClient, item: ReleaseItem) {
  await client.query(
    `UPDATE public.location_catalog
     SET
       is_active=false,
       content_status='draft',
       alesya_enabled=false,
       source_reference=$2,
       source_verified_at=now(),
       last_verified_at=now(),
       moderated_by='customer-137-release-v3-identity-lock',
       moderated_at=now(),
       rag_status='pending',
       rag_indexed_at=NULL
     WHERE id=$1`,
    [
      item.catalog_id,
      `BLOCKED_IDENTITY_MISMATCH | ${item.notes ?? ""}`.trim()
    ]
  );
}

async function mergeSulaAndArchiveDuplicate(client: pg.PoolClient, item: ReleaseItem) {
  if (!item.merge_into) throw new Error("Sula duplicate missing merge_into");

  const target = await client.query(
    `SELECT id FROM public.location_catalog WHERE id=$1 FOR UPDATE`,
    [item.merge_into]
  );
  if (!target.rows[0]) throw new Error(`Merge target not found: ${item.merge_into}`);

  await client.query(
    `UPDATE public.location_catalog
     SET
       aliases=ARRAY(
         SELECT DISTINCT x
         FROM unnest(COALESCE(aliases,ARRAY[]::text[]) || $2::text[] || ARRAY[$3]::text[]) x
         WHERE btrim(x) <> ''
         ORDER BY x
       ),
       theme_tags=ARRAY(
         SELECT DISTINCT x
         FROM unnest(COALESCE(theme_tags,ARRAY[]::text[]) || $4::text[]) x
         WHERE btrim(x) <> ''
         ORDER BY x
       ),
       contact_website=COALESCE(NULLIF(contact_website,''),NULLIF($5,'')),
       contact_email=COALESCE(NULLIF(contact_email,''),NULLIF($6,'')),
       contact_phone=COALESCE(NULLIF(contact_phone,''),NULLIF($7,'')),
       working_hours=COALESCE(NULLIF(working_hours,''),NULLIF($8,'')),
       last_verified_at=now(),
       source_verified_at=now(),
       moderated_by='customer-137-release-v3-sula-merge',
       moderated_at=now(),
       rag_status='pending',
       rag_indexed_at=NULL
     WHERE id=$1`,
    [
      item.merge_into,
      item.aliases ?? [],
      item.name_ru,
      item.theme_tags ?? [],
      item.contact_website,
      item.contact_email,
      item.contact_phone,
      item.working_hours
    ]
  );

  for (const url of item.source_urls ?? []) {
    const mergedItem = { ...item, catalog_id: item.merge_into, publication_mode: "public" as const };
    await insertSource(client, mergedItem, url, currentRunId);
  }

  await client.query(
    `UPDATE public.location_catalog
     SET
       is_active=false,
       content_status='archived',
       alesya_enabled=false,
       source_reference=$2,
       moderated_by='customer-137-release-v3-duplicate-merged',
       moderated_at=now(),
       rag_status='pending',
       rag_indexed_at=NULL
     WHERE id=$1`,
    [
      item.catalog_id,
      `MERGED_INTO:${item.merge_into} | ${item.notes ?? ""}`
    ]
  );
}

let currentRunId = "";

const RELEASE_MARKER = "data_customer137_v3_2026_09_20";

async function main() {
  const client = await pool.connect();
  currentRunId = `customer-137-v3-${new Date().toISOString().replace(/[:.]/g, "-")}-${randomUUID().slice(0,8)}`;

  try {
    await client.query(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        id TEXT PRIMARY KEY,
        applied_at TIMESTAMPTZ NOT NULL DEFAULT now()
      )
    `);

    const already = await client.query("SELECT 1 FROM schema_migrations WHERE id=$1", [RELEASE_MARKER]);
    if ((already.rowCount ?? 0) > 0) {
      console.log(`[customer137-v3] already applied (${RELEASE_MARKER}); skipping DB mutation.`);
      return;
    }

    await client.query("BEGIN");

    console.log("===== CUSTOMER 137 RELEASE V3 =====");
    console.log("run:", currentRunId);
    console.log(`public=${publicItems.length} draft=${draftItems.length} archived=${archivedItems.length}`);

    const existing = await client.query(
      `SELECT id FROM public.location_catalog WHERE id=ANY($1::text[]) FOR UPDATE`,
      [ids]
    );
    if (existing.rows.length !== 137) {
      const found = new Set(existing.rows.map((r:any) => r.id));
      const missing = ids.filter((id) => !found.has(id));
      console.log("MISSING CATALOG IDS:", missing);
      throw new Error(`Catalog rows found ${existing.rows.length}/137. Fail-closed: no missing rows are auto-created.`);
    }

    await client.query(
      `INSERT INTO public.location_catalog_import_runs
       (run_id,source_name,status,metadata_json)
       VALUES ($1,'customer-137-release-v3','running',$2::jsonb)`,
      [
        currentRunId,
        JSON.stringify({
          public: 107,
          draft: 29,
          archived_duplicate: 1,
          new_public_from_49: 19,
          planet_public: 88
        })
      ]
    );

    console.log("Preparing customer photos...");
    const prepared = [];
    let photoIndex = 0;
    for (const p of photoMap) {
      photoIndex++;
      const filePath = path.join(photosRoot, p.filename);
      if (!fs.existsSync(filePath)) throw new Error(`Missing photo file: ${filePath}`);
      const encoded = await encodePhoto(filePath);
      prepared.push({ ...p, encoded });
      if (photoIndex % 20 === 0 || photoIndex === 137) {
        console.log(`Prepared photos ${photoIndex}/137`);
      }
    }

    console.log("Writing 137 photos...");
    let photoWritten = 0;
    for (const p of prepared) {
      await upsertCustomerPhoto(client, p.catalog_id, p.filename, p.encoded);
      photoWritten++;
      if (photoWritten % 20 === 0 || photoWritten === 137) {
        console.log(`Photos written ${photoWritten}/137`);
      }
    }

    console.log("Applying catalog enrichment and publication policy...");
    let changed = 0;
    for (const item of items) {
      const before = await client.query(
        `SELECT to_jsonb(lc) AS row FROM public.location_catalog lc WHERE id=$1`,
        [item.catalog_id]
      );

      if (item.publication_mode === "archive-duplicate") {
        await mergeSulaAndArchiveDuplicate(client, item);
      } else if (item.identity_locked) {
        await lockIdentityDraft(client, item);
      } else {
        await updateNormalCard(client, item);
      }

      // Identity-locked evidence must never be attached to the wrong catalog entity.
      // Sula's canonical target receives its sources inside mergeSulaAndArchiveDuplicate().
      if (!item.identity_locked && item.publication_mode !== "archive-duplicate") {
        for (const url of item.source_urls ?? []) {
          await insertSource(client, item, url, currentRunId);
        }
      }

      const after = await client.query(
        `SELECT to_jsonb(lc) AS row FROM public.location_catalog lc WHERE id=$1`,
        [item.catalog_id]
      );

      await client.query(
        `INSERT INTO public.location_catalog_change_history
          (run_id,catalog_id,action,before_json,after_json)
         VALUES ($1,$2,$3,$4::jsonb,$5::jsonb)`,
        [
          currentRunId,
          item.catalog_id,
          `customer-137-v3:${item.publication_mode}`,
          JSON.stringify(before.rows[0]?.row ?? null),
          JSON.stringify(after.rows[0]?.row ?? null)
        ]
      );

      changed++;
      if (changed % 20 === 0 || changed === 137) {
        console.log(`Catalog rows processed ${changed}/137`);
      }
    }

    const publicIds = publicItems.map((x) => x.catalog_id);
    const draftIds = draftItems.map((x) => x.catalog_id);
    const archivedIds = archivedItems.map((x) => x.catalog_id);

    /*
     * Archive only non-target exact canonical duplicates that would hide one
     * of our 107 approved public cards.
     */
    const collisions = await client.query(
      `SELECT DISTINCT lc.id AS target_id, duplicate.id AS duplicate_id
       FROM public.location_catalog lc
       JOIN public.location_catalog duplicate
         ON duplicate.id < lc.id
        AND duplicate.is_active=true
        AND duplicate.content_status='published'
        AND lower(regexp_replace(COALESCE(NULLIF(duplicate.name_ru,''),duplicate.name),'[^[:alnum:]]+','','g')) =
            lower(regexp_replace(COALESCE(NULLIF(lc.name_ru,''),lc.name),'[^[:alnum:]]+','','g'))
        AND round(duplicate.lat,4)=round(lc.lat,4)
        AND round(duplicate.lng,4)=round(lc.lng,4)
       WHERE lc.id=ANY($1::text[])
         AND NOT (duplicate.id=ANY($2::text[]))`,
      [publicIds, ids]
    );

    const duplicateIds = [...new Set(collisions.rows.map((r:any) => r.duplicate_id))];
    if (duplicateIds.length) {
      console.log("Archiving non-target canonical duplicates:", duplicateIds);
      await client.query(
        `UPDATE public.location_catalog
         SET is_active=false,content_status='archived',alesya_enabled=false,
             rag_status='pending',rag_indexed_at=NULL,
             moderated_by='customer-137-release-v3-canonical-dedupe',moderated_at=now()
         WHERE id=ANY($1::text[])`,
        [duplicateIds]
      );
    }

    const publicCheck = await client.query(
      `SELECT lc.id,lc.name_ru,lc.description_ru,lc.lat::float8 AS lat,lc.lng::float8 AS lng
       FROM public.location_catalog lc
       WHERE lc.id=ANY($1::text[])
         AND lc.is_active=true
         AND lc.content_status='published'
         AND lc.alesya_enabled=true
         AND length(btrim(COALESCE(lc.description_ru,lc.description,'')))>=80
         AND ${PUBLIC_TOURIST_CANONICAL_SQL}
       ORDER BY lc.id`,
      [publicIds]
    );
    if (publicCheck.rows.length !== 107) {
      const ok = new Set(publicCheck.rows.map((r:any) => r.id));
      const bad = publicIds.filter((id) => !ok.has(id));
      console.log("BAD PUBLIC/CANONICAL:", bad);
      throw new Error(`Public canonical readiness ${publicCheck.rows.length}/107`);
    }
    for (const row of publicCheck.rows) {
      if (!validBelarus(Number(row.lat), Number(row.lng))) {
        throw new Error(`Invalid Belarus coordinates for public card ${row.id}: ${row.lat},${row.lng}`);
      }
    }

    const photoCheck = await client.query(
      `SELECT lc.id
       FROM public.location_catalog lc
       JOIN public.location_catalog_photos lcp ON lcp.catalog_id=lc.id
       WHERE lc.id=ANY($1::text[])
         AND ${PUBLISHABLE_PHOTO_SQL}
         AND greatest(lcp.width,lcp.height)>=600
         AND least(lcp.width,lcp.height)>=400`,
      [ids]
    );
    if (photoCheck.rows.length !== 137) {
      const ok = new Set(photoCheck.rows.map((r:any) => r.id));
      const bad = ids.filter((id) => !ok.has(id));
      console.log("BAD PHOTOS:", bad);
      throw new Error(`Photo readiness ${photoCheck.rows.length}/137`);
    }

    const draftCheck = await client.query(
      `SELECT id FROM public.location_catalog
       WHERE id=ANY($1::text[])
         AND is_active=false
         AND content_status='draft'
         AND alesya_enabled=false`,
      [draftIds]
    );
    if (draftCheck.rows.length !== 29) {
      throw new Error(`Draft policy ${draftCheck.rows.length}/29`);
    }

    const archivedCheck = await client.query(
      `SELECT id FROM public.location_catalog
       WHERE id=ANY($1::text[])
         AND is_active=false
         AND content_status='archived'
         AND alesya_enabled=false`,
      [archivedIds]
    );
    if (archivedCheck.rows.length !== 1) {
      throw new Error(`Archived duplicate policy ${archivedCheck.rows.length}/1`);
    }

    await client.query(
      `UPDATE public.location_catalog_import_runs
       SET status='completed',completed_at=now(),
           metadata_json=metadata_json || $2::jsonb
       WHERE run_id=$1`,
      [
        currentRunId,
        JSON.stringify({
          public_ready: 107,
          drafts: 29,
          archived_duplicate: 1,
          photos_ready: 137,
          archived_non_target_duplicates: duplicateIds.length
        })
      ]
    );

    await client.query(
      `INSERT INTO schema_migrations (id)
       VALUES ($1)
       ON CONFLICT (id) DO NOTHING`,
      [RELEASE_MARKER]
    );

    await client.query("COMMIT");

    console.log("");
    console.log("===== DATABASE APPLY COMPLETE =====");
    console.log("Public + Alesya target: 107/107");
    console.log("Draft + no Alesya:     29/29");
    console.log("Merged/archived dup:    1/1");
    console.log("Photos ready:          137/137");
    console.log("RAG status is pending for changed public cards.");
    console.log("Run npm run rag:index next.");
  } catch (error) {
    try { await client.query("ROLLBACK"); } catch {}
    console.error("");
    console.error("RELEASE ROLLED BACK. Database content transaction was not committed.");
    throw error;
  } finally {
    client.release();
    await pool.end();
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
