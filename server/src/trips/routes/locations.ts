import { Router } from "express";
import { z } from "zod";
import { query, withTransaction } from "../../db.js";
import type { AuthedRequest } from "../../auth/middleware.js";
import { optionalAuth, requireAuth } from "../../auth/middleware.js";
import { assertTripMember } from "../access.js";
import { touchTrip } from "../onboarding.js";
import { resolveTripBudgetCurrency, syncRouteEntryFeesToBudget } from "../budgetSync.js";
import { loadLocationsSection } from "../sectionLoaders.js";
import { rebuildRouteFromLocationSelectionsInTx } from "../routeFromSelections.js";
import { hub } from "../../ws/hub.js";
import { sendCachedJson } from "../../lib/httpCache.js";
import {
  catalogPhotoPublicPath,
  getStoredCatalogPhoto,
} from "../../catalog/photos.js";

export const catalogRouter = Router();

type CatalogRow = {
  id: string;
  name_key: string;
  name: string;
  description_key: string;
  description: string;
  category: string;
  rating: string;
  price_key: string | null;
  price: string;
  duration_key: string | null;
  duration: string;
  image: string;
  lat: string;
  lng: string;
  city: string | null;
  region: string | null;
  source_category: string | null;
  entry_fee: string | null;
  working_hours: string | null;
  best_season: string | null;
  name_ru: string | null;
  name_en: string | null;
  name_be: string | null;
  name_zh: string | null;
  has_stored_photo?: boolean;
  total_count?: string;
};

function catalogNames(r: CatalogRow) {
  const ru = r.name_ru || r.name;
  const en = r.name_en || ru;
  const be = r.name_be || ru;
  const zh = r.name_zh || ru;
  return { ru, en, be, zh };
}

function mapCatalogRow(r: CatalogRow) {
  const hasStoredPhoto = Boolean(r.has_stored_photo);
  const names = catalogNames(r);
  return {
    id: r.id,
    nameKey: r.name_key,
    name: names.ru,
    displayName: names.ru,
    names,
    descriptionKey: r.description_key,
    description: r.description,
    category: r.category,
    rating: Number(r.rating),
    priceKey: r.price_key ?? undefined,
    price: r.price,
    durationKey: r.duration_key ?? undefined,
    duration: r.duration,
    image: hasStoredPhoto ? catalogPhotoPublicPath(r.id) : (r.image?.trim() ?? ""),
    hasStoredPhoto,
    coordinates: [Number(r.lat), Number(r.lng)] as [number, number],
    city: r.city ?? undefined,
    region: r.region ?? undefined,
    sourceCategory: r.source_category ?? undefined,
    entryFee: r.entry_fee != null ? Number(r.entry_fee) : undefined,
    workingHours: r.working_hours ?? undefined,
    bestSeason: r.best_season ?? undefined,
    nameRu: names.ru,
    nameEn: r.name_en ?? undefined,
    nameBe: names.be,
    nameZh: names.zh,
  };
}

const CATEGORY_GROUPS: Record<string, string[]> = {
  culture: [
    "culture",
    "castle",
    "church",
    "estate",
    "fortress",
    "industrial",
    "memorial",
    "museum",
    "palace",
    "interactive-museum",
    "beverage-museum",
    "children-railway",
  ],
  food: [
    "food",
    "restaurant",
    "cafe",
    "market",
    "farm-tasting",
    "food-workshop",
    "food-production-tour",
    "beverage-production-tour",
  ],
  nature: ["nature", "active-recreation"],
  entertainment: ["entertainment", "theatre", "circus", "zoo", "water-park", "karting", "active-recreation"],
};

catalogRouter.get("/", optionalAuth, async (req, res) => {
  const idsRaw = typeof req.query.ids === "string" ? req.query.ids : "";
  const ids = idsRaw
    .split(",")
    .map((value) => value.trim())
    .filter(Boolean)
    .slice(0, 80);

  if (ids.length > 0) {
    const rows = await query<CatalogRow>(
      `SELECT lc.id, lc.name_key, lc.name, lc.description_key, lc.description, lc.category, lc.rating,
              lc.price_key, lc.price, lc.duration_key, lc.duration, lc.image, lc.lat, lc.lng,
              lc.city, lc.region, lc.source_category, lc.entry_fee, lc.working_hours, lc.best_season,
              lc.name_ru, lc.name_en, lc.name_be, lc.name_zh,
              (lcp.catalog_id IS NOT NULL) AS has_stored_photo
       FROM location_catalog lc
       LEFT JOIN location_catalog_photos lcp ON lcp.catalog_id = lc.id
       WHERE lc.is_active = true AND lc.id = ANY($1::text[])
       ORDER BY array_position($1::text[], lc.id)`,
      [ids]
    );

    const payload = {
      items: rows.map(mapCatalogRow),
      cities: [],
      total: rows.length,
      page: 1,
      limit: ids.length,
      totalPages: rows.length > 0 ? 1 : 0,
    };

    sendCachedJson(req, res, payload, { maxAgeSec: 600, sMaxAgeSec: 1800 });
    return;
  }

  const category = typeof req.query.category === "string" ? req.query.category : null;
  const city = typeof req.query.city === "string" ? req.query.city.trim().slice(0, 120) : "";
  const q = typeof req.query.q === "string" ? req.query.q.trim().slice(0, 120) : "";
  const page = Math.max(1, Number.parseInt(String(req.query.page ?? "1"), 10) || 1);
  const limit = Math.min(48, Math.max(1, Number.parseInt(String(req.query.limit ?? "24"), 10) || 24));
  const offset = (page - 1) * limit;

  const params: unknown[] = [];
  const conditions = ["lc.is_active = true"];

  if (category && category !== "all") {
    const group = CATEGORY_GROUPS[category];
    if (group?.length) {
      params.push(group);
      conditions.push(`lc.category = ANY($${params.length}::text[])`);
    } else {
      params.push(category);
      conditions.push(`lc.category = $${params.length}`);
    }
  }

  const cityFilterParams = [...params];
  const cityFilterWhere = conditions.join(" AND ");

  if (city) {
    params.push(city);
    conditions.push(`lc.city = $${params.length}`);
  }

  if (q) {
    params.push(`%${q.replace(/[%_\\]/g, "")}%`);
    const idx = params.length;
    conditions.push(
      `(lc.name ILIKE $${idx} OR lc.name_ru ILIKE $${idx} OR lc.name_en ILIKE $${idx} OR lc.name_be ILIKE $${idx} OR lc.name_zh ILIKE $${idx} OR lc.description ILIKE $${idx} OR lc.city ILIKE $${idx} OR lc.region ILIKE $${idx})`
    );
  }

  const where = conditions.join(" AND ");
  params.push(limit, offset);

  const cityRows = await query<{ city: string }>(
    `SELECT DISTINCT lc.city
     FROM location_catalog lc
     WHERE ${cityFilterWhere}
       AND lc.city IS NOT NULL
       AND btrim(lc.city) <> ''
     ORDER BY lc.city ASC`,
    cityFilterParams,
  );

  const rows = await query<CatalogRow>(
    `SELECT lc.id, lc.name_key, lc.name, lc.description_key, lc.description, lc.category, lc.rating,
            lc.price_key, lc.price, lc.duration_key, lc.duration, lc.image, lc.lat, lc.lng,
            lc.city, lc.region, lc.source_category, lc.entry_fee, lc.working_hours, lc.best_season,
            lc.name_ru, lc.name_en, lc.name_be, lc.name_zh,
            (lcp.catalog_id IS NOT NULL) AS has_stored_photo,
            COUNT(*) OVER()::text AS total_count
     FROM location_catalog lc
     LEFT JOIN location_catalog_photos lcp ON lcp.catalog_id = lc.id
     WHERE ${where}
     ORDER BY lc.rating DESC, lc.name ASC
     LIMIT $${params.length - 1} OFFSET $${params.length}`,
    params
  );

  const total = Number(rows[0]?.total_count ?? 0);
  const totalPages = total > 0 ? Math.ceil(total / limit) : 0;

  const payload = {
    items: rows.map(mapCatalogRow),
    cities: cityRows.map((row) => row.city),
    total,
    page,
    limit,
    totalPages,
  };

  sendCachedJson(req, res, payload, { maxAgeSec: 600, sMaxAgeSec: 1800 });
});

catalogRouter.get("/:catalogId/photo.webp", optionalAuth, async (req, res) => {
  const catalogId = req.params.catalogId?.trim();
  if (!catalogId) return res.status(400).end();

  const photo = await getStoredCatalogPhoto(catalogId);
  if (!photo) return res.status(404).end();

  const etag = `"${photo.content_hash}"`;
  if (req.headers["if-none-match"] === etag) {
    return res.status(304).end();
  }

  res.setHeader("Content-Type", "image/webp");
  res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
  res.setHeader("ETag", etag);
  res.setHeader("Content-Length", String(photo.byte_size));
  res.send(photo.webp);
});

export const locationsRouter = Router({ mergeParams: true });
locationsRouter.use(requireAuth);

locationsRouter.get("/", async (req: AuthedRequest, res) => {
  const tripId = req.params.tripId!;
  const access = await assertTripMember(tripId, req.user!.sub);
  if (!access) return res.status(404).json({ error: "Trip not found" });

  res.json(await loadLocationsSection(tripId));
});

const selectionsSchema = z.object({
  location_ids: z.array(z.string()).optional(),
  locationIds: z.array(z.string()).optional(),
});

locationsRouter.put("/selections", async (req: AuthedRequest, res) => {
  const tripId = req.params.tripId!;
  const access = await assertTripMember(tripId, req.user!.sub);
  if (!access) return res.status(404).json({ error: "Trip not found" });

  const parsed = selectionsSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Invalid payload" });

  const ids = [...new Set(parsed.data.location_ids ?? parsed.data.locationIds ?? [])];

  try {
    await withTransaction(async (client) => {
      const existingRes = await client.query<{
        catalog_location_id: string;
        lat: string;
        lng: string;
        name: string;
        description: string;
      }>(
        `SELECT catalog_location_id, lat, lng, name, description
         FROM trip_location_selections WHERE trip_id = $1`,
        [tripId]
      );
      const existingById = new Map(
        existingRes.rows.map((row) => [row.catalog_location_id, row])
      );

      await client.query("DELETE FROM trip_location_selections WHERE trip_id = $1", [tripId]);

      for (const locId of ids) {
        const catalogRes = await client.query<{
          id: string;
          lat: string;
          lng: string;
          name: string;
          description: string;
        }>(
          `SELECT id, lat, lng, COALESCE(NULLIF(name_ru, ''), NULLIF(name, ''), id) AS name, description
           FROM location_catalog WHERE id = $1 AND is_active = true`,
          [locId]
        );

        const row = catalogRes.rows[0] ?? existingById.get(locId);
        if (!row) continue;

        await client.query(
          `INSERT INTO trip_location_selections (trip_id, catalog_location_id, added_by, lat, lng, name, description)
           VALUES ($1, $2, $3, $4, $5, $6, $7)
           ON CONFLICT (trip_id, catalog_location_id) DO UPDATE SET
             lat = EXCLUDED.lat,
             lng = EXCLUDED.lng,
             name = EXCLUDED.name,
             description = EXCLUDED.description`,
          [tripId, locId, req.user!.sub, row.lat, row.lng, row.name, row.description]
        );
      }

      await rebuildRouteFromLocationSelectionsInTx(client, tripId);
    });

    await touchTrip(tripId);
    const tripCurrency = resolveTripBudgetCurrency(access.trip);
    await syncRouteEntryFeesToBudget(tripId, tripCurrency);
    hub.broadcast(tripId, { type: "route_updated" });
    hub.broadcast(tripId, { type: "calendar_updated" });
    hub.broadcast(tripId, { type: "budget_updated" });
    res.status(204).end();
  } catch (err) {
    console.error("[locations] save selections failed:", err);
    res.status(500).json({ error: "Failed to save location selections" });
  }
});
