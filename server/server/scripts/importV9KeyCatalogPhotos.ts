import "../src/env.js";
import { importCatalogPhotoFromUrl } from "../src/catalog/photos.js";
import { loadVerifiedWikimediaPhoto } from "../src/catalog/wikimediaPhoto.js";
import { query } from "../src/db.js";

const apply = process.argv.includes("--apply");

const PHOTO_MANIFEST = [
  { id: "dombrovka-lock-augustow-canal-sopotskin", file: "Augustov canal Dombrovka1.jpg" },
  { id: "saint-sophia-cathedral-polotsk-vitebskaya-oblast", file: "Modern photos of Cathedral of Saint Sophia in Polotsk.jpg" },
  { id: "official-polotsk-transfiguration", file: "Belarus-Polatsk-Church of Transfiguration-1.jpg" },
  { id: "kalozha-church-grodno-grodnenskaya-oblast", file: "Kalozha Church in Hrodna - Dec 6, 2018 (2).jpg" },
  { id: "brest-fortress-brest-brestskaya-oblast", file: "Brest Brest Fortress Kholm Gate 9209 2150.jpg" },
] as const;

async function main(): Promise<void> {
  const existing = await query<{ id: string }>(
    `SELECT id FROM public.location_catalog WHERE id = ANY($1::text[])`,
    [PHOTO_MANIFEST.map((item) => item.id)],
  );
  const existingIds = new Set(existing.map((row) => row.id));
  const missing = PHOTO_MANIFEST.filter((item) => !existingIds.has(item.id));
  if (missing.length) throw new Error(`Target catalog rows are missing: ${missing.map((item) => item.id).join(", ")}`);

  const report: Array<Record<string, unknown>> = [];
  for (const item of PHOTO_MANIFEST) {
    const photo = await loadVerifiedWikimediaPhoto(item.file);
    if (apply) {
      const ok = await importCatalogPhotoFromUrl(item.id, photo.imageUrl, {
        attribution: photo.attribution,
        licenseCode: photo.licenseCode,
        licenseUrl: photo.licenseUrl,
        sourcePageUrl: photo.sourcePageUrl,
        verifiedAt: new Date(),
      });
      if (!ok) throw new Error(`Photo import failed for ${item.id}`);
    }
    report.push({ id: item.id, file: item.file, status: apply ? "imported" : "verified", ...photo });
  }
  console.log(JSON.stringify({ mode: apply ? "apply" : "preview", items: report }, null, 2));
}

main().catch((error) => {
  console.error(error instanceof Error ? error.stack ?? error.message : error);
  process.exit(1);
});
