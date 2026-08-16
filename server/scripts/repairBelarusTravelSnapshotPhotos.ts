import "../src/env.js";
import fs from "node:fs/promises";
import path from "node:path";
import { pool, query, queryOne } from "../src/db.js";
import { importCatalogPhotoFromWebp } from "../src/catalog/photos.js";
import { stableBelarusTravelId, type BelarusTravelCard } from "../src/catalog/belarusTravel.js";

type SnapshotItem = {
  url: string;
  id?: string;
  status: "ready" | "needs-geocode" | "lodging" | "failed";
  card?: BelarusTravelCard;
  localPhoto?: string | null;
  photoError?: string | null;
};

type SnapshotFile = {
  source: string;
  reuseNoticeFound: boolean;
  results: SnapshotItem[];
};

type CatalogRow = {
  id: string;
  name: string;
  name_ru: string | null;
  city: string | null;
  lat: string;
  lng: string;
  source_url: string | null;
  source_reference: string | null;
};

function argValue(argv: string[], name: string): string | undefined {
  return argv.find((arg) => arg.startsWith(`${name}=`))?.slice(name.length + 1);
}

function normalize(value: string | null | undefined): string {
  return String(value ?? "")
    .toLowerCase()
    .replace(/[«»„“”"'’`]/g, "")
    .replace(/ё/g, "е")
    .replace(/[^a-zа-я0-9]+/gi, " ")
    .trim();
}

function distanceKm(aLat: number, aLng: number, bLat: number, bLng: number): number {
  const rad = (value: number) => value * Math.PI / 180;
  const dLat = rad(bLat - aLat);
  const dLng = rad(bLng - aLng);
  const x = Math.sin(dLat / 2) ** 2 + Math.cos(rad(aLat)) * Math.cos(rad(bLat)) * Math.sin(dLng / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(x), Math.sqrt(1 - x));
}

async function resolveParent(item: SnapshotItem, card: BelarusTravelCard): Promise<CatalogRow | null> {
  const candidateIds = Array.from(new Set([item.id, stableBelarusTravelId(item.url)].filter(Boolean))) as string[];
  const sourceReference = `belarus.travel:${card.slug}`;
  const rows = await query<CatalogRow>(
    `SELECT id, name, name_ru, city, lat::text, lng::text, source_url, source_reference
     FROM location_catalog
     WHERE rtrim(COALESCE(source_url, ''), '/') = rtrim($1, '/')
        OR source_reference = $2
        OR id = ANY($3::text[])
        OR lower(name) = lower($4)
        OR lower(COALESCE(name_ru, '')) = lower($4)
     ORDER BY
       CASE WHEN rtrim(COALESCE(source_url, ''), '/') = rtrim($1, '/') THEN 0 ELSE 1 END,
       CASE WHEN source_reference = $2 THEN 0 ELSE 1 END,
       CASE WHEN id = ANY($3::text[]) THEN 0 ELSE 1 END,
       id ASC
     LIMIT 100`,
    [card.sourceUrl, sourceReference, candidateIds, card.title],
  );
  if (!rows.length) return null;

  const source = card.sourceUrl.replace(/\/$/, "");
  const direct = rows.find((row) => row.source_url?.replace(/\/$/, "") === source)
    ?? rows.find((row) => row.source_reference === sourceReference)
    ?? rows.find((row) => candidateIds.includes(row.id));
  if (direct) return direct;

  const title = normalize(card.title);
  const titled = rows.filter((row) => normalize(row.name_ru || row.name) === title);
  for (const row of titled) {
    if (card.city && row.city && normalize(card.city) === normalize(row.city)) return row;
    if (card.latitude != null && card.longitude != null) {
      const lat = Number(row.lat);
      const lng = Number(row.lng);
      if (Number.isFinite(lat) && Number.isFinite(lng) && distanceKm(card.latitude, card.longitude, lat, lng) <= 3) return row;
    }
  }
  return titled.length === 1 ? titled[0]! : null;
}

async function main() {
  const argv = process.argv.slice(2);
  const input = path.resolve(process.cwd(), argValue(argv, "--input") ?? ".cache/belarus-travel-remaining-2775/places.json");
  const dryRun = argv.includes("--dry-run");
  const raw = await fs.readFile(input, "utf8");
  const snapshot = JSON.parse(raw) as SnapshotFile;
  const snapshotDir = path.dirname(input);

  if (new URL(snapshot.source).origin !== "https://ru.belarus.travel") throw new Error(`Unexpected snapshot source: ${snapshot.source}`);
  if (!snapshot.reuseNoticeFound) throw new Error("Snapshot does not contain the verified Belarus.travel reuse notice; refusing photo repair.");

  const items = snapshot.results.filter((item) =>
    item.status === "ready"
    && item.card?.objectKind === "attraction"
    && item.card.latitude != null
    && item.card.longitude != null
    && Boolean(item.localPhoto && item.card.imageUrl && !item.photoError)
  );

  const counts: Record<string, number> = {};
  let done = 0;
  for (const item of items) {
    const card = item.card!;
    const parent = await resolveParent(item, card);
    if (!parent) {
      counts["parent:missing"] = (counts["parent:missing"] ?? 0) + 1;
      done += 1;
      continue;
    }

    const existingPhoto = await queryOne<{ catalog_id: string }>(
      `SELECT catalog_id FROM location_catalog_photos
       WHERE catalog_id = $1 AND is_approved = true AND octet_length(webp) > 0`,
      [parent.id],
    );
    if (existingPhoto) {
      counts["photo:already-ok"] = (counts["photo:already-ok"] ?? 0) + 1;
      done += 1;
      continue;
    }

    const localPhoto = path.resolve(snapshotDir, item.localPhoto!);
    if (dryRun) {
      counts["photo:would-repair"] = (counts["photo:would-repair"] ?? 0) + 1;
      done += 1;
      continue;
    }

    try {
      const webp = await fs.readFile(localPhoto);
      const ok = await importCatalogPhotoFromWebp(parent.id, webp, card.imageUrl!, {
        attribution: "Belarus.travel",
        licenseCode: "proprietary-approved",
        sourcePageUrl: card.sourceUrl,
        verifiedAt: card.fetchedAt,
      });
      counts[ok ? "photo:repaired" : "photo:failed"] = (counts[ok ? "photo:repaired" : "photo:failed"] ?? 0) + 1;
      if (ok) {
        await query(
          `UPDATE location_catalog SET
             image = $2,
             photo_source_url = $2,
             photo_attribution = 'Belarus.travel',
             photo_license_code = 'proprietary-approved',
             photo_license_url = NULL,
             photo_verified_at = $3::timestamptz,
             photo_approved = true,
             rag_status = 'pending',
             rag_indexed_at = NULL
           WHERE id = $1`,
          [parent.id, card.imageUrl, new Date(card.fetchedAt)],
        );
      }
    } catch (error) {
      counts["photo:failed"] = (counts["photo:failed"] ?? 0) + 1;
      console.warn(`[snapshot-photo-repair] ${parent.id}: ${error instanceof Error ? error.message : error}`);
    }

    done += 1;
    if (done % 250 === 0 || done === items.length) console.log(`[snapshot-photo-repair] ${done}/${items.length}`);
  }

  console.log(`[snapshot-photo-repair] summary ${JSON.stringify(counts)} dryRun=${dryRun}`);
}

main()
  .catch((error) => {
    console.error("[snapshot-photo-repair] FATAL", error instanceof Error ? error.stack ?? error.message : error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await pool.end().catch(() => undefined);
  });
