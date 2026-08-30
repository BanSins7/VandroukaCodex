import "../src/env.js";
import fs from "node:fs";
import sharp from "sharp";
import { query } from "../src/db.js";
import { catalogPhotoPublicPath, importCatalogPhotoFromWebp } from "../src/catalog/photos.js";

const REGISTRY_KEY = "struve-ossownitza";
const EXPECTED_CATALOG_ID = "official-struve-ossownitza";
const UNESCO_DOSSIER_URL = "https://whc.unesco.org/uploads/nominations/1187.pdf";
const DEFAULT_FILE = "/tmp/v10-oss-unesco/poppler/img-000.jpg";
const NATIVE_WIDTH = 920;
const NATIVE_HEIGHT = 609;
const LICENSE_CODE = "proprietary-approved";
const DEFAULT_ATTRIBUTION = "Struve Geodetic Arc nomination dossier 1187, Photograph 53 (2003); State Party submission: Belarus";

const apply = process.argv.includes("--apply");
const confirmRights = process.argv.includes("--confirm-rights");
const filePath = process.argv.find((arg) => arg.startsWith("--file="))?.slice("--file=".length) || DEFAULT_FILE;
const attribution = process.argv.find((arg) => arg.startsWith("--attribution="))?.slice("--attribution=".length).trim() || DEFAULT_ATTRIBUTION;
const licenseUrl = process.argv.find((arg) => arg.startsWith("--license-url="))?.slice("--license-url=".length).trim() || null;

if (!fs.existsSync(filePath)) throw new Error(`Native Photograph 53 file not found: ${filePath}`);
if (!attribution) throw new Error("Attribution must not be empty");

const input = fs.readFileSync(filePath);
const inputMeta = await sharp(input).metadata();

if (inputMeta.width !== NATIVE_WIDTH || inputMeta.height !== NATIVE_HEIGHT) {
  throw new Error(
    `Refusing non-native Ossownitza image: expected ${NATIVE_WIDTH}x${NATIVE_HEIGHT}, got ${inputMeta.width ?? 0}x${inputMeta.height ?? 0}`,
  );
}

// Format-only normalization: no resize, crop or enlargement. The release exception
// deliberately requires the stored WebP to remain exactly the native 920x609 raster.
const webp = await sharp(input).webp({ quality: 86 }).toBuffer();
const webpMeta = await sharp(webp).metadata();

if (
  webpMeta.format !== "webp" ||
  webpMeta.width !== NATIVE_WIDTH ||
  webpMeta.height !== NATIVE_HEIGHT
) {
  throw new Error(
    `Stored WebP would not preserve the native raster: got ${webpMeta.format ?? "unknown"} ${webpMeta.width ?? 0}x${webpMeta.height ?? 0}`,
  );
}

type TargetRow = {
  id: string;
  name: string;
  content_status: string;
  is_active: boolean;
};

const targets = await query<TargetRow>(
  `SELECT DISTINCT lc.id,lc.name,lc.content_status,lc.is_active
     FROM public.location_catalog lc
     JOIN public.location_catalog_sources lcs ON lcs.catalog_id=lc.id
    WHERE lcs.metadata_json->>'sourceRegistry'='belarus-by-v2'
      AND lcs.metadata_json->>'registryKey'=$1`,
  [REGISTRY_KEY],
);

if (targets.length !== 1) {
  throw new Error(
    `Expected exactly one ${REGISTRY_KEY} catalog row, found ${targets.length}`,
  );
}

const target = targets[0]!;

if (target.id !== EXPECTED_CATALOG_ID) {
  throw new Error(
    `Refusing unexpected Ossownitza catalog id: expected ${EXPECTED_CATALOG_ID}, got ${target.id}`,
  );
}

const preview = {
  mode: apply ? "apply" : "preview",
  catalogId: target.id,
  name: target.name,
  currentStatus: target.content_status,
  currentActive: target.is_active,
  file: filePath,
  native: `${NATIVE_WIDTH}x${NATIVE_HEIGHT}`,
  storedFormat: "webp",
  storedDimensions: `${webpMeta.width}x${webpMeta.height}`,
  source: UNESCO_DOSSIER_URL,
  registryKey: REGISTRY_KEY,
  licenseCode: LICENSE_CODE,
  attribution,
  rightsConfirmed: confirmRights,
};

if (!apply) {
  console.log(JSON.stringify(preview, null, 2));
  console.log(
    "[ossownitza-photo] PREVIEW ONLY: rerun with --apply --confirm-rights only after reuse + WebP transcoding rights are confirmed.",
  );
  process.exit(0);
}

if (!confirmRights) {
  throw new Error(
    "Refusing write: --confirm-rights is required. It means the project has verified permission to republish Photograph 53 and transcode the native raster to stored WebP.",
  );
}

const verifiedAt = new Date();

const imported = await importCatalogPhotoFromWebp(
  target.id,
  webp,
  UNESCO_DOSSIER_URL,
  {
    attribution,
    licenseCode: LICENSE_CODE,
    licenseUrl,
    sourcePageUrl: UNESCO_DOSSIER_URL,
    verifiedAt,
  },
  { archiveReason: "v10-ossownitza-unesco-photo53" },
);

if (!imported) {
  throw new Error("UNESCO Photograph 53 WebP import failed");
}

await query(
  `UPDATE public.location_catalog
      SET image=$2,
          photo_source_url=$3,
          photo_attribution=$4,
          photo_license_code=$5,
          photo_license_url=$6,
          photo_verified_at=$7,
          photo_approved=true
    WHERE id=$1`,
  [
    target.id,
    catalogPhotoPublicPath(target.id),
    UNESCO_DOSSIER_URL,
    attribution,
    LICENSE_CODE,
    licenseUrl,
    verifiedAt,
  ],
);

type StoredRow = {
  catalog_id: string;
  width: number;
  height: number;
  source_url: string | null;
  source_page_url: string | null;
  license_code: string | null;
  is_approved: boolean;
};

const stored = await query<StoredRow>(
  `SELECT catalog_id,width,height,source_url,source_page_url,license_code,is_approved
     FROM public.location_catalog_photos WHERE catalog_id=$1`,
  [target.id],
);

const row = stored[0];

if (
  !row ||
  row.width !== NATIVE_WIDTH ||
  row.height !== NATIVE_HEIGHT ||
  !row.is_approved ||
  row.source_url !== UNESCO_DOSSIER_URL ||
  row.source_page_url !== UNESCO_DOSSIER_URL ||
  row.license_code !== LICENSE_CODE
) {
  throw new Error(`Post-import verification failed for ${target.id}`);
}

console.log(
  JSON.stringify(
    {
      ...preview,
      rightsConfirmed: true,
      imported: true,
      parentSynced: true,
    },
    null,
    2,
  ),
);

console.log("OSSOWNITZA_UNESCO_PHOTO_IMPORT=OK");
