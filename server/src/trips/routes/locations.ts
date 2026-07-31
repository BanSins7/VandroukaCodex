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
import {
  LEGACY_CATEGORY_GROUPS,
  isPhotoPublishable,
  parseCatalogPriceQuery,
  publicRating,
  validatePublicRemoteUrl,
} from "../../catalog/contracts.js";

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
  description_ru: string | null;
  description_en: string | null;
  description_be: string | null;
  description_zh: string | null;
  locale_fallbacks: string[] | null;
  source_url: string | null;
  source_reference: string | null;
  last_verified_at: Date | string | null;
  stale_after: Date | string | null;
  rating_source_url: string | null;
  rating_scale: string | null;
  rating_count: number | null;
  rating_verified_at: Date | string | null;
  duration_minutes: number | null;
  duration_source: string | null;
  duration_verified_at: Date | string | null;
  entry_fee_source_url: string | null;
  entry_fee_source_reference: string | null;
  entry_fee_verified_at: Date | string | null;
  working_hours_source_url: string | null;
  working_hours_verified_at: Date | string | null;
  photo_attribution: string | null;
  photo_license_code: string | null;
  photo_license_url: string | null;
  photo_source_page_url: string | null;
  photo_verified_at: Date | string | null;
  photo_is_approved: boolean | null;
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

function isStale(staleAfter: Date | string | null): boolean {
  if (!staleAfter) return true;
  const timestamp = new Date(staleAfter).getTime();
  return !Number.isFinite(timestamp) || timestamp <= Date.now();
}

function publicUrlOrNull(value: string | null): string | null {
  if (!value) return null;
  try {
    return validatePublicRemoteUrl(value).toString();
  } catch {
    return null;
  }
}

function mapCatalogRow(r: CatalogRow) {
  const photoPublishable = Boolean(r.has_stored_photo) && isPhotoPublishable({
    approved: Boolean(r.photo_is_approved),
    attribution: r.photo_attribution,
    licenseCode: r.photo_license_code,
    sourceUrl: r.photo_source_page_url,
    verifiedAt: r.photo_verified_at,
  });
  const names = catalogNames(r);
  const descriptions = {
    ru: r.description_ru || r.description,
    en: r.description_en || r.description_ru || r.description,
    be: r.description_be || r.description_ru || r.description,
    zh: r.description_zh || r.description_ru || r.description,
  };
  const rating = publicRating({
    value: Number.isFinite(Number(r.rating)) ? Number(r.rating) : null,
    sourceUrl: r.rating_source_url,
    scale: r.rating_scale == null ? null : Number(r.rating_scale),
    count: r.rating_count,
  });
  const entryFeeSourceUrl = publicUrlOrNull(r.entry_fee_source_url);
  const hoursSourceUrl = publicUrlOrNull(r.working_hours_source_url);
  const sourceUrl = publicUrlOrNull(r.source_url);
  const hasVerifiedPrice = Boolean(entryFeeSourceUrl || r.entry_fee_source_reference);
  const hasVerifiedHours = Boolean(hoursSourceUrl && r.working_hours_verified_at);
  const stale = isStale(r.stale_after);
  return {
    id: r.id,
    nameKey: r.name_key,
    name: names.ru,
    displayName: names.ru,
    names,
    descriptionKey: r.description_key,
    description: descriptions.ru,
    descriptions,
    localeFallbacks: r.locale_fallbacks ?? [],
    category: r.category,
    rating,
    ratingMeta: rating == null ? null : {
      sourceUrl: r.rating_source_url,
      scale: Number(r.rating_scale),
      count: r.rating_count,
      verifiedAt: r.rating_verified_at,
    },
    priceKey: undefined,
    price: hasVerifiedPrice && r.entry_fee != null ? Number(r.entry_fee) : null,
    durationKey: r.duration_key ?? undefined,
    duration: r.duration_source ? r.duration : null,
    durationMinutes: r.duration_source ? r.duration_minutes : null,
    durationMeta: r.duration_source ? {
      source: r.duration_source,
      verifiedAt: r.duration_verified_at,
    } : null,
    image: photoPublishable ? catalogPhotoPublicPath(r.id) : "",
    hasStoredPhoto: photoPublishable,
    photo: photoPublishable ? {
      attribution: r.photo_attribution,
      license: r.photo_license_code,
      licenseUrl: publicUrlOrNull(r.photo_license_url),
      sourceUrl: publicUrlOrNull(r.photo_source_page_url),
      verifiedAt: r.photo_verified_at,
    } : null,
    coordinates: [Number(r.lat), Number(r.lng)] as [number, number],
    city: r.city ?? undefined,
    region: r.region ?? undefined,
    sourceCategory: r.source_category ?? undefined,
    entryFee: hasVerifiedPrice && r.entry_fee != null ? Number(r.entry_fee) : null,
    entryFeeMeta: hasVerifiedPrice ? {
      sourceUrl: entryFeeSourceUrl,
      verifiedAt: r.entry_fee_verified_at,
      stale,
    } : null,
    workingHours: hasVerifiedHours ? r.working_hours : null,
    workingHoursMeta: hasVerifiedHours ? {
      sourceUrl: hoursSourceUrl,
      verifiedAt: r.working_hours_verified_at,
      stale,
    } : null,
    bestSeason: r.best_season ?? undefined,
    nameRu: names.ru,
    nameEn: r.name_en ?? undefined,
    nameBe: names.be,
    nameZh: names.zh,
    source: {
      url: sourceUrl,
      verifiedAt: r.last_verified_at,
      stale,
    },
  };
}

const PUBLIC_COLUMNS = `lc.id, lc.name_key, lc.name, lc.description_key, lc.description, lc.category, lc.rating,
  lc.price_key, lc.price, lc.duration_key, lc.duration, lc.image, lc.lat, lc.lng,
  lc.city, lc.region, lc.source_category, lc.entry_fee, lc.working_hours, lc.best_season,
  lc.name_ru, lc.name_en, lc.name_be, lc.name_zh,
  lc.description_ru, lc.description_en, lc.description_be, lc.description_zh, lc.locale_fallbacks,
  lc.source_url, lc.source_reference, lc.last_verified_at, lc.stale_after,
  lc.rating_source_url, lc.rating_scale, lc.rating_count, lc.rating_verified_at,
  lc.duration_minutes, lc.duration_source, lc.duration_verified_at,
  lc.entry_fee_source_url, lc.entry_fee_source_reference, lc.entry_fee_verified_at,
  lc.working_hours_source_url, lc.working_hours_verified_at,
  lcp.attribution AS photo_attribution, lcp.license_code AS photo_license_code,
  lcp.license_url AS photo_license_url, lcp.source_page_url AS photo_source_page_url,
  lcp.verified_at AS photo_verified_at, lcp.is_approved AS photo_is_approved,
  (lcp.catalog_id IS NOT NULL) AS has_stored_photo`;

catalogRouter.get("/", optionalAuth, async (req, res) => {
  const idsRaw = typeof req.query.ids === "string" ? req.query.ids : "";
  const ids = idsRaw
    .split(",")
    .map((value) => value.trim())
    .filter(Boolean)
    .slice(0, 80);

  if (ids.length > 0) {
    const rows = await query<CatalogRow>(
      `SELECT ${PUBLIC_COLUMNS}
       FROM location_catalog lc
       LEFT JOIN location_catalog_photos lcp ON lcp.catalog_id = lc.id
       WHERE lc.is_active = true AND lc.content_status = 'published' AND lc.id = ANY($1::text[])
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
      pricePolicy: { unknown: "include", currency: "BYN" },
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
  let priceQuery: ReturnType<typeof parseCatalogPriceQuery>;
  try {
    priceQuery = parseCatalogPriceQuery({
      minPrice: req.query.minPrice,
      maxPrice: req.query.maxPrice,
      unknownPrice: req.query.unknownPrice,
    });
  } catch (error) {
    return res.status(400).json({
      error: "CATALOG_INVALID_PRICE_FILTER",
      message: error instanceof Error ? error.message : "Invalid price filter",
    });
  }

  const params: unknown[] = [];
  const conditions = ["lc.is_active = true", "lc.content_status = 'published'"];

  if (category && category !== "all") {
    const group = LEGACY_CATEGORY_GROUPS[category as keyof typeof LEGACY_CATEGORY_GROUPS];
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

  const verifiedPrice = "(lc.entry_fee IS NOT NULL AND (lc.entry_fee_source_url IS NOT NULL OR lc.entry_fee_source_reference IS NOT NULL))";
  if (priceQuery.unknownPrice === "only") {
    conditions.push(`NOT ${verifiedPrice}`);
  } else {
    const priceBounds: string[] = [];
    if (priceQuery.minPrice != null) {
      params.push(priceQuery.minPrice);
      priceBounds.push(`lc.entry_fee >= $${params.length}`);
    }
    if (priceQuery.maxPrice != null) {
      params.push(priceQuery.maxPrice);
      priceBounds.push(`lc.entry_fee <= $${params.length}`);
    }
    if (priceQuery.unknownPrice === "exclude") {
      conditions.push(verifiedPrice);
      if (priceBounds.length) conditions.push(...priceBounds);
    } else if (priceBounds.length) {
      conditions.push(`(NOT ${verifiedPrice} OR (${verifiedPrice} AND ${priceBounds.join(" AND ")}))`);
    }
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
    `SELECT ${PUBLIC_COLUMNS},
            COUNT(*) OVER()::text AS total_count
     FROM location_catalog lc
     LEFT JOIN location_catalog_photos lcp ON lcp.catalog_id = lc.id
     WHERE ${where}
     ORDER BY lc.category ASC, COALESCE(lc.city, '') ASC, COALESCE(lc.name_ru, lc.name) ASC, lc.id ASC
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
    pricePolicy: { unknown: priceQuery.unknownPrice, currency: "BYN" },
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
