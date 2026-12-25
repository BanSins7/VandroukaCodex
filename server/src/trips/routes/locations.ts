import { Router, type Response } from "express";
import { z } from "zod";
import { lockTrip, query, runInTransaction, type DbClient } from "../../db.js";
import type { AuthedRequest } from "../../auth/middleware.js";
import { optionalAuth, requireAuth } from "../../auth/middleware.js";
import { assertTripMember } from "../access.js";
import { touchTrip } from "../onboarding.js";
import { resolveTripBudgetCurrency, syncRouteEntryFeesToBudget } from "../budgetSync.js";
import { loadLocationsSection } from "../sectionLoaders.js";
import { rebuildRouteFromLocationSelectionsInTx } from "../routeFromSelections.js";
import { hub } from "../../ws/hub.js";
import {
  ActivitySelectionError,
  addActivitySelectionInTx,
  applyActivitySelectionDiffInTx,
  listActivitySelectionsInTx,
  removeActivitySelectionInTx,
  updateActivitySelectionInTx,
  type ActivitySelectionSource,
} from "../activitySelections.js";
import { sendCachedJson } from "../../lib/httpCache.js";
import { cached, cacheTtlMs } from "../../lib/asyncTtlCache.js";
import { getEffectiveBillingAccess } from "../../billing/service.js";
import {
  catalogPhotoPublicPath,
  getStoredCatalogPhoto,
} from "../../catalog/photos.js";
import {
  LEGACY_CATEGORY_GROUPS,
  isBelarusCoordinate,
  isPhotoPublishable,
  normalizeCatalogThemeTags,
  parseCatalogPriceQuery,
  publicRating,
  validatePublicRemoteUrl,
} from "../../catalog/contracts.js";
import { PUBLIC_TOURIST_CANONICAL_SQL } from "../../catalog/publicPolicy.js";

export const catalogRouter = Router();

const HIDDEN_CALENDAR_EVENT_SQL =
  `NOT ('calendar-event' = ANY(COALESCE(lc.theme_tags, ARRAY[]::text[])))`;

const STATIC_INTERNAL_CATALOG_IMAGE_SQL =
  `COALESCE(lc.image, '') ~ '^/catalog-static/[A-Za-z0-9._/-]+$'`;

const ACTIVITY_INCLUDE_SQL = `(
  lower(COALESCE(lc.category, '')) = 'entertainment'
  OR lower(COALESCE(lc.source_category, '')) ~
    '(актив|спорт|вел|байдар|каяк|лыж|поход|рафт|конн|рыбал|охот|sup|квест|adventure|sport|bike|kayak|hike|ski|rafting|horse|fishing)'
  OR lower(COALESCE(lc.name_ru, lc.name, '')) ~
    '(вел|байдар|каяк|лыж|поход|рафт|конн|рыбал|охот|sup|квест|актив|спорт|экстрим|прокат|маршрут)'
  OR EXISTS (
    SELECT 1
    FROM unnest(COALESCE(lc.theme_tags, ARRAY[]::text[])) AS tag
    WHERE lower(tag) ~
      '(activ|sport|bike|kayak|hike|ski|raft|horse|fish|hunt|adventure)'
  )
)`;

const ACTIVITY_EXCLUDE_SQL = `lower(
  COALESCE(lc.name_ru, lc.name, '')
  || ' ' || COALESCE(lc.description_ru, lc.description, '')
  || ' ' || COALESCE(lc.source_category, '')
) !~ '(могил|захорон|кладбищ|братск[[:space:]-]+могил|воинск[[:space:]-]+захорон|военн[^[:space:]]*[[:space:]-]+(могил|захорон|мемориал)|cemetery|grave|burial|war[[:space:]-]+memorial)'`;

const CATALOG_PUBLIC_CACHE_TTL_MS = cacheTtlMs("CATALOG_PUBLIC_CACHE_TTL_MS", 30_000);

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
  address: string | null;
  price_details: string | null;
  contact_website: string | null;
  contact_email: string | null;
  contact_phone: string | null;
  source_tags: string[] | null;
  theme_tags: string[] | null;
  aliases: string[] | null;
  unesco_status: string | null;
  protected_area_tags: string[] | null;
  alesya_enabled: boolean;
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

function publicNonBelarusTravelUrl(value: string | null): string | null {
  const safe = publicUrlOrNull(value);
  if (!safe) return null;
  try {
    const host = new URL(safe).hostname.toLowerCase();
    if (host === "belarus.travel" || host.endsWith(".belarus.travel")) return null;
  } catch {
    return null;
  }
  return safe;
}

function mapCatalogRow(r: CatalogRow) {
  const staticInternalImage = /^\/(?:events-all|catalog-static)\/[A-Za-z0-9._/-]+$/.test(r.image || "") ? r.image : "";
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
  const rating = publicRating(Number.isFinite(Number(r.rating)) ? Number(r.rating) : null);
  const entryFeeSourceUrl = publicUrlOrNull(r.entry_fee_source_url);
  const hoursSourceUrl = publicUrlOrNull(r.working_hours_source_url);
  const hasVerifiedPrice = r.entry_fee != null;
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
      scale: 5,
      count: r.rating_count ?? 0,
      verifiedAt: r.rating_verified_at,
    },
    priceKey: undefined,
    price: hasVerifiedPrice && r.entry_fee != null ? Number(r.entry_fee) : null,
    durationKey: r.duration_key ?? undefined,
    duration: r.duration || null,
    durationMinutes: r.duration_minutes,
    durationMeta: r.duration_source ? {
      source: r.duration_source,
      verifiedAt: r.duration_verified_at,
    } : null,
    image: photoPublishable ? catalogPhotoPublicPath(r.id) : staticInternalImage,
    hasStoredPhoto: photoPublishable,
    photo: photoPublishable ? {
      attribution: r.photo_attribution,
      license: r.photo_license_code,
      licenseUrl: publicUrlOrNull(r.photo_license_url),
      sourceUrl: publicNonBelarusTravelUrl(r.photo_source_page_url),
      verifiedAt: r.photo_verified_at,
    } : null,
    coordinates: [Number(r.lat), Number(r.lng)] as [number, number],
    city: r.city ?? undefined,
    region: r.region ?? undefined,
    sourceCategory: r.source_category ?? undefined,
    address: r.address ?? undefined,
    priceDetails: r.price_details ?? undefined,
    contacts: {
      website: publicNonBelarusTravelUrl(r.contact_website),
      email: r.contact_email ?? null,
      phone: r.contact_phone ?? null,
    },
    themeTags: r.theme_tags ?? [],
    aliases: r.aliases ?? [],
    unescoStatus: (r.unesco_status && (r.theme_tags ?? []).includes(`unesco-${r.unesco_status === "world-heritage" ? "world-heritage" : r.unesco_status}`)) ? r.unesco_status : null,
    protectedAreaTags: r.protected_area_tags ?? [],
    alesyaEnabled: r.alesya_enabled,
    entryFee: hasVerifiedPrice && r.entry_fee != null ? Number(r.entry_fee) : null,
    entryFeeMeta: hasVerifiedPrice ? {
      verifiedAt: r.entry_fee_verified_at,
      stale,
    } : null,
    workingHours: hasVerifiedHours ? r.working_hours : null,
    workingHoursMeta: hasVerifiedHours ? {
      verifiedAt: r.working_hours_verified_at,
      stale,
    } : null,
    bestSeason: r.best_season ?? undefined,
    nameRu: names.ru,
    nameEn: r.name_en ?? undefined,
    nameBe: names.be,
    nameZh: names.zh,
    source: {
      verifiedAt: r.last_verified_at,
      stale,
    },
  };
}

const PUBLISHABLE_PHOTO_SQL = `(lcp.catalog_id IS NOT NULL
  AND lcp.is_approved = true
  AND lcp.attribution IS NOT NULL AND btrim(lcp.attribution) <> ''
  AND lower(regexp_replace(btrim(lcp.license_code), '[ _]+', '-', 'g')) = ANY(ARRAY[
    'cc0','cc0-1.0','cc-by-2.0','cc-by-3.0','cc-by-4.0',
    'cc-by-sa-2.0','cc-by-sa-3.0','cc-by-sa-4.0','public-domain','pexels-license','proprietary-approved'
  ]::text[])
  AND lcp.source_page_url IS NOT NULL AND btrim(lcp.source_page_url) <> ''
  AND lcp.verified_at IS NOT NULL)`;

const PUBLIC_COLUMNS = `lc.id, lc.name_key, lc.name, lc.description_key, lc.description, lc.category, lc.rating,
  lc.price_key, lc.price, lc.duration_key, lc.duration, lc.image, lc.lat, lc.lng,
  lc.city, lc.region, lc.source_category, lc.address, lc.price_details,
  lc.contact_website, lc.contact_email, lc.contact_phone, lc.source_tags,
  lc.theme_tags, lc.aliases, lc.unesco_status, lc.protected_area_tags, lc.alesya_enabled,
  lc.entry_fee, lc.working_hours, lc.best_season,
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

const routeCoordinateSchema = z.tuple([z.number(), z.number()]);
const routeSuggestionCorridorSchema = z.object({
  // V2 keeps independently routed legs separate so missing legs and flights
  // can never create a fake straight-line tourist corridor. routeGeometry is
  // retained only as a backwards-compatible single-segment input.
  routeSegments: z.array(z.array(routeCoordinateSchema).min(2).max(600)).min(1).max(80).optional(),
  routeGeometry: z.array(routeCoordinateSchema).min(2).max(1500).optional(),
  radiusKm: z.number().min(0.5).max(20).default(10),
}).superRefine((value, ctx) => {
  const segments = value.routeSegments ?? (value.routeGeometry ? [value.routeGeometry] : []);
  if (segments.length === 0) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, message: "routeSegments are required" });
    return;
  }
  const totalPoints = segments.reduce((sum, points) => sum + points.length, 0);
  if (totalPoints > 1500) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, message: "route corridor is too detailed" });
  }
});

type RouteCoordinate = [number, number];

const ROUTE_SUGGESTION_CACHE_TTL_MS = cacheTtlMs("ROUTE_SUGGESTION_CACHE_TTL_MS", 30_000);
const ROUTE_SUGGESTION_RATE_WINDOW_MS = 60_000;
const ROUTE_SUGGESTION_RATE_MAX = 40;
const routeSuggestionRate = new Map<string, { count: number; resetAt: number }>();

function allowRouteSuggestionRequest(clientKey: string): boolean {
  const now = Date.now();
  const current = routeSuggestionRate.get(clientKey);
  if (!current || current.resetAt <= now) {
    routeSuggestionRate.set(clientKey, { count: 1, resetAt: now + ROUTE_SUGGESTION_RATE_WINDOW_MS });
  } else {
    current.count += 1;
    if (current.count > ROUTE_SUGGESTION_RATE_MAX) return false;
  }

  if (routeSuggestionRate.size > 512) {
    for (const [key, value] of routeSuggestionRate) {
      if (value.resetAt <= now) routeSuggestionRate.delete(key);
    }
  }
  return true;
}

function routeRadians(value: number): number {
  return (value * Math.PI) / 180;
}

function routeHaversineDistanceKm(a: RouteCoordinate, b: RouteCoordinate): number {
  const earthRadiusKm = 6371.0088;
  const lat1 = routeRadians(a[0]);
  const lat2 = routeRadians(b[0]);
  const dLat = lat2 - lat1;
  const dLng = routeRadians(b[1] - a[1]);
  const sinLat = Math.sin(dLat / 2);
  const sinLng = Math.sin(dLng / 2);
  const h = sinLat * sinLat + Math.cos(lat1) * Math.cos(lat2) * sinLng * sinLng;
  return 2 * earthRadiusKm * Math.asin(Math.min(1, Math.sqrt(h)));
}

function simplifyRouteSegment(points: RouteCoordinate[], minSpacingKm = 0.8): RouteCoordinate[] {
  if (points.length <= 2) return points;
  const simplified: RouteCoordinate[] = [points[0]!];
  for (let index = 1; index < points.length - 1; index += 1) {
    const point = points[index]!;
    if (routeHaversineDistanceKm(simplified[simplified.length - 1]!, point) >= minSpacingKm) {
      simplified.push(point);
    }
  }
  const last = points[points.length - 1]!;
  if (routeHaversineDistanceKm(simplified[simplified.length - 1]!, last) > 0.01) simplified.push(last);
  return simplified;
}

function routePointToSegmentDistanceKm(
  point: RouteCoordinate,
  start: RouteCoordinate,
  end: RouteCoordinate,
): number {
  const earthRadiusKm = 6371.0088;
  const referenceLat = routeRadians(point[0]);
  const project = ([lat, lng]: RouteCoordinate) => ({
    x: earthRadiusKm * routeRadians(lng - point[1]) * Math.cos(referenceLat),
    y: earthRadiusKm * routeRadians(lat - point[0]),
  });
  const a = project(start);
  const b = project(end);
  const abX = b.x - a.x;
  const abY = b.y - a.y;
  const denominator = abX * abX + abY * abY;
  if (denominator <= Number.EPSILON) return Math.hypot(a.x, a.y);
  const t = Math.max(0, Math.min(1, (-(a.x * abX + a.y * abY)) / denominator));
  return Math.hypot(a.x + t * abX, a.y + t * abY);
}

function routePointDistanceKm(point: RouteCoordinate, routeSegments: RouteCoordinate[][]): number {
  let best = Number.POSITIVE_INFINITY;
  for (const route of routeSegments) {
    for (let index = 0; index < route.length - 1; index += 1) {
      const distance = routePointToSegmentDistanceKm(point, route[index]!, route[index + 1]!);
      if (distance < best) best = distance;
      if (best < 0.05) return best;
    }
  }
  return best;
}

function routeSuggestionCacheKey(routeSegments: RouteCoordinate[][], radiusKm: number): string {
  return `catalog:route-v2:${radiusKm.toFixed(2)}:${routeSegments
    .map((points) => points.map(([lat, lng]) => `${lat.toFixed(4)},${lng.toFixed(4)}`).join(";"))
    .join("|")}`;
}

catalogRouter.get("/", optionalAuth, async (req, res) => {
  const idsRaw = typeof req.query.ids === "string" ? req.query.ids : "";
  const ids = idsRaw
    .split(",")
    .map((value) => value.trim())
    .filter(Boolean)
    .slice(0, 80);

  if (ids.length > 0) {
    const payload = await cached(`catalog:ids:${ids.join(",")}`, CATALOG_PUBLIC_CACHE_TTL_MS, async () => {
      const rows = await query<CatalogRow>(
        `SELECT ${PUBLIC_COLUMNS}
         FROM location_catalog lc
         LEFT JOIN location_catalog_photos lcp ON lcp.catalog_id = lc.id
         WHERE lc.is_active = true AND lc.content_status = 'published' AND ${PUBLIC_TOURIST_CANONICAL_SQL} AND lc.id = ANY($1::text[])
         ORDER BY array_position($1::text[], lc.id)`,
        [ids]
      );

      return {
        items: rows.map(mapCatalogRow),
        cities: [],
        total: rows.length,
        page: 1,
        limit: ids.length,
        totalPages: rows.length > 0 ? 1 : 0,
        pricePolicy: { unknown: "include", currency: "BYN" },
      };
    });

    sendCachedJson(req, res, payload, { maxAgeSec: 600, sMaxAgeSec: 1800 });
    return;
  }

  const category = typeof req.query.category === "string" ? req.query.category : null;
  const kind = typeof req.query.kind === "string" ? req.query.kind.trim().toLowerCase() : "";
  const withPhoto = req.query.withPhoto === "1" || req.query.withPhoto === "true";
  const city = typeof req.query.city === "string" ? req.query.city.trim().slice(0, 120) : "";
  const q = typeof req.query.q === "string" ? req.query.q.trim().slice(0, 120) : "";
  // Cities are stored in Russian. A client in another language sends the Russian
  // names whose translation matches the search text.
  const matchedCities = q && typeof req.query.matchedCities === "string"
    ? [...new Set(req.query.matchedCities.split(",").map((name) => name.trim().slice(0, 120)).filter(Boolean))].slice(0, 20)
    : [];
  const rawTheme = typeof req.query.theme === "string" ? req.query.theme.slice(0, 240) : "";
  const requestedThemes = rawTheme.split(",").map((value) => value.trim()).filter(Boolean).slice(0, 8);
  const themes = normalizeCatalogThemeTags(requestedThemes);
  if (requestedThemes.length && !themes.length) {
    return res.status(400).json({ error: "CATALOG_INVALID_THEME_FILTER", message: "Unknown catalog theme" });
  }
  const page = Math.max(1, Number.parseInt(String(req.query.page ?? "1"), 10) || 1);
  const limit = Math.min(48, Math.max(1, Number.parseInt(String(req.query.limit ?? "24"), 10) || 24));
  const offset = (page - 1) * limit;
  const sort = typeof req.query.sort === "string" ? req.query.sort.trim().toLowerCase() : "";
  const nearLat = Number(typeof req.query.nearLat === "string" ? req.query.nearLat : Number.NaN);
  const nearLng = Number(typeof req.query.nearLng === "string" ? req.query.nearLng : Number.NaN);
  const hasNear = Number.isFinite(nearLat) && Number.isFinite(nearLng);
  if ((sort === "distance" || sort === "recommended") && (!hasNear || !isBelarusCoordinate(nearLat, nearLng))) {
    return res.status(400).json({
      error: "CATALOG_INVALID_NEAR_COORDINATES",
      message: "nearLat and nearLng must be valid Belarus coordinates for distance sorting",
    });
  }
  if (sort && sort !== "distance" && sort !== "recommended") {
    return res.status(400).json({ error: "CATALOG_INVALID_SORT", message: "Unknown catalog sort" });
  }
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
  const conditions = ["lc.is_active = true", "lc.content_status = 'published'", PUBLIC_TOURIST_CANONICAL_SQL, HIDDEN_CALENDAR_EVENT_SQL];
  if (withPhoto) {
    conditions.push(`(${PUBLISHABLE_PHOTO_SQL} OR ${STATIC_INTERNAL_CATALOG_IMAGE_SQL})`);
  }

  if (kind === "lodging") {
    conditions.push(`(
      lower(COALESCE(lc.category, '')) = ANY(ARRAY['lodging','hotel','accommodation']::text[])
      OR lower(COALESCE(lc.source_category, '')) ~ '(lodg|hotel|hostel|guest|stay|resort|санатор|гостиниц|отел|хостел|усадьб)'
      OR EXISTS (
        SELECT 1 FROM unnest(COALESCE(lc.source_tags, ARRAY[]::text[])) AS tag
        WHERE lower(tag) ~ '(lodg|hotel|hostel|guest|stay|resort|санатор|гостиниц|отел|хостел|усадьб)'
      )
      OR lower(COALESCE(lc.name_ru, lc.name, '')) ~ '(гостиниц|отел|хостел|гостев(ой|ая)[[:space:]-]+дом|агроусадьб|санатор|hotel|hostel|guest[[:space:]-]*house|resort|inn)'
    )`);
  }

  if (category && category !== "all") {
    if (category === "activities") {
      conditions.push(ACTIVITY_INCLUDE_SQL);
      conditions.push(ACTIVITY_EXCLUDE_SQL);
    } else {
      const group = LEGACY_CATEGORY_GROUPS[category as keyof typeof LEGACY_CATEGORY_GROUPS];
      if (group?.length) {
        params.push(group);
        conditions.push(`lc.category = ANY($${params.length}::text[])`);
      } else {
        params.push(category);
        conditions.push(`lc.category = $${params.length}`);
      }
    }
  }

  if (themes.length) {
    params.push(themes);
    conditions.push(`lc.theme_tags && $${params.length}::text[]`);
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
    let matchedCityPredicate = "";
    if (matchedCities.length > 0) {
      params.push(matchedCities);
      matchedCityPredicate = ` OR lc.city = ANY($${params.length}::text[])`;
    }
    conditions.push(
      `(lc.name ILIKE $${idx} OR lc.name_ru ILIKE $${idx} OR lc.name_en ILIKE $${idx} OR lc.name_be ILIKE $${idx} OR lc.name_zh ILIKE $${idx} OR lc.description ILIKE $${idx} OR lc.description_en ILIKE $${idx} OR lc.description_be ILIKE $${idx} OR lc.description_zh ILIKE $${idx} OR lc.city ILIKE $${idx} OR lc.region ILIKE $${idx} OR EXISTS (SELECT 1 FROM unnest(COALESCE(lc.aliases, ARRAY[]::text[])) AS alias WHERE alias ILIKE $${idx})${matchedCityPredicate})`
    );
  }

  const verifiedPrice = "(lc.entry_fee IS NOT NULL)";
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
  let distanceSql: string | null = null;
  if (sort === "distance" || sort === "recommended") {
    params.push(nearLat, nearLng);
    const nearLatIndex = params.length - 1;
    const nearLngIndex = params.length;
    distanceSql = `(6371 * acos(LEAST(1.0, GREATEST(-1.0,
      cos(radians($${nearLatIndex}::double precision)) * cos(radians(lc.lat::double precision)) *
      cos(radians(lc.lng::double precision) - radians($${nearLngIndex}::double precision)) +
      sin(radians($${nearLatIndex}::double precision)) * sin(radians(lc.lat::double precision))
    ))))`;
  }
  const orderBy = sort === "distance" && distanceSql
    ? `${distanceSql} ASC, COALESCE(lc.rating,0) DESC, COALESCE(lc.name_ru, lc.name) ASC, lc.id ASC`
    : sort === "recommended" && distanceSql
      ? `CASE
           WHEN ${distanceSql} <= 30 THEN 0
           WHEN ${distanceSql} <= 80 THEN 1
           WHEN ${distanceSql} <= 160 THEN 2
           ELSE 3
         END ASC,
         CASE WHEN lc.unesco_status IN ('world-heritage','tentative') THEN 0 ELSE 1 END ASC,
         cardinality(COALESCE(lc.theme_tags, ARRAY[]::text[])) DESC,
         COALESCE(lc.rating,0) DESC,
         ${distanceSql} ASC,
         COALESCE(lc.name_ru, lc.name) ASC,
         lc.id ASC`
      : `lc.category ASC, COALESCE(lc.city, '') ASC, COALESCE(lc.name_ru, lc.name) ASC, lc.id ASC`;
  params.push(limit, offset);

  const cacheKey = `catalog:query:${req.originalUrl}`;
  const payload = await cached(cacheKey, CATALOG_PUBLIC_CACHE_TTL_MS, async () => {
    const cityRows = await query<{ city: string }>(
      `SELECT DISTINCT lc.city
       FROM location_catalog lc
       LEFT JOIN location_catalog_photos lcp ON lcp.catalog_id = lc.id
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
       ORDER BY ${orderBy}
       LIMIT $${params.length - 1} OFFSET $${params.length}`,
      params
    );

    const total = Number(rows[0]?.total_count ?? 0);
    const totalPages = total > 0 ? Math.ceil(total / limit) : 0;

    return {
      items: rows.map(mapCatalogRow),
      cities: cityRows.map((row) => row.city),
      total,
      page,
      limit,
      totalPages,
      pricePolicy: { unknown: priceQuery.unknownPrice, currency: "BYN" },
    };
  });

  sendCachedJson(req, res, payload, { maxAgeSec: 600, sMaxAgeSec: 1800 });
});

catalogRouter.post("/route-suggestions", optionalAuth, async (req, res) => {
  const clientKey = req.ip || req.socket.remoteAddress || "unknown";
  if (!allowRouteSuggestionRequest(clientKey)) {
    return res.status(429).json({
      error: "CATALOG_ROUTE_SUGGESTIONS_RATE_LIMIT",
      message: "Too many route suggestion requests",
    });
  }

  const parsed = routeSuggestionCorridorSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({
      error: "CATALOG_INVALID_ROUTE_CORRIDOR",
      message: "routeSegments must contain valid route coordinates and radiusKm must be between 0.5 and 20",
    });
  }

  const rawSegments = (parsed.data.routeSegments
    ?? (parsed.data.routeGeometry ? [parsed.data.routeGeometry] : [])) as RouteCoordinate[][];
  if (rawSegments.some((segment) => segment.some(([lat, lng]) => !isBelarusCoordinate(lat, lng)))) {
    return res.status(400).json({
      error: "CATALOG_INVALID_ROUTE_COORDINATES",
      message: "Route coordinates must be valid Belarus coordinates",
    });
  }

  // Bound CPU work independently of browser behavior. Each routed leg stays
  // separate; simplification never creates a segment between two different legs.
  const routeSegments = rawSegments
    .map((segment) => simplifyRouteSegment(segment, 0.8))
    .filter((segment) => segment.length >= 2);
  if (routeSegments.length === 0) {
    return res.json({ items: [], radiusKm: parsed.data.radiusKm });
  }

  const radiusKm = parsed.data.radiusKm;
  const routePoints = routeSegments.flat();
  const lats = routePoints.map(([lat]) => lat);
  const lngs = routePoints.map(([, lng]) => lng);
  const minLat = Math.min(...lats);
  const maxLat = Math.max(...lats);
  const minLng = Math.min(...lngs);
  const maxLng = Math.max(...lngs);
  const centerLat = (minLat + maxLat) / 2;
  const latPadding = radiusKm / 110.574;
  const lngPadding = radiusKm / (111.32 * Math.max(0.2, Math.cos(routeRadians(centerLat))));

  const cacheKey = routeSuggestionCacheKey(routeSegments, radiusKm);
  const payload = await cached(cacheKey, ROUTE_SUGGESTION_CACHE_TTL_MS, async () => {
    const rows = await query<CatalogRow>(
      `SELECT ${PUBLIC_COLUMNS}
       FROM location_catalog lc
       LEFT JOIN location_catalog_photos lcp ON lcp.catalog_id = lc.id
       WHERE lc.is_active = true
         AND lc.content_status = 'published'
         AND ${PUBLIC_TOURIST_CANONICAL_SQL}
         AND lc.lat::double precision BETWEEN $1 AND $2
         AND lc.lng::double precision BETWEEN $3 AND $4`,
      [
        minLat - latPadding,
        maxLat + latPadding,
        minLng - lngPadding,
        maxLng + lngPadding,
      ],
    );

    const items = rows
      .map((row) => {
        const mapped = mapCatalogRow(row);
        const routeDistanceKm = routePointDistanceKm(mapped.coordinates, routeSegments);
        return { ...mapped, routeDistanceKm };
      })
      .filter((item) => Number.isFinite(item.routeDistanceKm) && item.routeDistanceKm <= radiusKm)
      .sort((a, b) => {
        if (Math.abs(a.routeDistanceKm - b.routeDistanceKm) > 0.02) {
          return a.routeDistanceKm - b.routeDistanceKm;
        }
        return (b.rating ?? 0) - (a.rating ?? 0);
      });

    return { items, radiusKm };
  });

  return res.json(payload);
});

type LegacyAttractionRow = {
  id: string;
  names: Record<string, string>;
  descriptions: Record<string, string>;
  visit_times: Record<string, string>;
  category: string;
  lat: number;
  lng: number;
  image: string;
};

/** Places of the first route planner, which old trips still refer to by id. */
catalogRouter.get("/legacy", async (req, res) => {
  const ids = (typeof req.query.ids === "string" ? req.query.ids : "")
    .split(",")
    .map((value) => value.trim())
    .filter(Boolean)
    .slice(0, 80);
  const rows = ids.length === 0
    ? []
    : await query<LegacyAttractionRow>("SELECT * FROM legacy_attractions WHERE id = ANY($1::text[])", [ids]);
  sendCachedJson(req, res, {
    items: rows.map((row) => ({
      id: row.id,
      names: row.names,
      descriptions: row.descriptions,
      visitTimes: row.visit_times,
      category: row.category,
      coordinates: [row.lat, row.lng],
      image: row.image,
    })),
  }, { maxAgeSec: 86_400, sMaxAgeSec: 86_400 });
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
  const access = await assertTripMember(tripId, req.user!.sub, "route:read");
  if (!access) return res.status(404).json({ error: "Trip not found" });

  res.json(await loadLocationsSection(tripId));
});

const selectionSourceSchema = z.enum(["manual", "onboarding", "alesya", "import"]);
const selectionsSchema = z.object({
  location_ids: z.array(z.string()).optional(),
  locationIds: z.array(z.string()).optional(),
  source: selectionSourceSchema.optional(),
});

function sendSelectionError(res: Response, error: unknown) {
  if (error instanceof ActivitySelectionError) {
    return res.status(error.status).json({ error: error.message, code: error.code, current: error.current });
  }
  console.error("[locations] selection mutation failed:", error);
  return res.status(500).json({ error: "Failed to save location selections", code: "ACTIVITY_SAVE_FAILED" });
}

async function routeSelectionLimitForUser(userId: string, tripId: string): Promise<number | null> {
  const billing = await getEffectiveBillingAccess(userId, tripId);
  return billing.tier === "FREE" ? 5 : null;
}

/**
 * Saved places, the route, the calendar and entry fees in the budget change
 * together or not at all. The group is notified after the commit.
 */
async function changeTripSelections<T>(
  tripId: string,
  trip: Parameters<typeof resolveTripBudgetCurrency>[0],
  change: (client: DbClient) => Promise<{ value: T; changed: boolean }>
): Promise<T> {
  const result = await runInTransaction(async (client) => {
    if (!(await lockTrip(client, tripId))) {
      throw new ActivitySelectionError(404, "TRIP_NOT_FOUND", "Trip not found");
    }
    const outcome = await change(client);
    if (outcome.changed) {
      await rebuildRouteFromLocationSelectionsInTx(client, tripId);
      await touchTrip(tripId);
      await syncRouteEntryFeesToBudget(tripId, resolveTripBudgetCurrency(trip));
    }
    return outcome;
  });
  if (result.changed) hub.broadcast(tripId, { type: "activity_selections_updated", tripId });
  return result.value;
}

locationsRouter.put("/selections", async (req: AuthedRequest, res) => {
  const tripId = req.params.tripId!;
  const access = await assertTripMember(tripId, req.user!.sub, "route:write");
  if (!access) return res.status(404).json({ error: "Trip not found" });

  const parsed = selectionsSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Invalid payload" });
  if (access.role !== "organizer") {
    return res.status(403).json({
      error: "Only the organizer can replace the shared activity list",
      code: "ACTIVITY_BULK_ORGANIZER_ONLY",
    });
  }

  const ids = [...new Set(parsed.data.location_ids ?? parsed.data.locationIds ?? [])];

  try {
    const maxSelections = await routeSelectionLimitForUser(req.user!.sub, tripId);
    await changeTripSelections(tripId, access.trip, async (client) => {
      const { changed } = await applyActivitySelectionDiffInTx(client, {
        tripId,
        actorUserId: req.user!.sub,
        source: (parsed.data.source ?? "manual") as ActivitySelectionSource,
        orderedCatalogIds: ids,
        maxSelections,
      });
      return { value: null, changed };
    });
    res.json(await loadLocationsSection(tripId));
  } catch (err) {
    return sendSelectionError(res, err);
  }
});

const addSelectionSchema = z.object({
  catalog_location_id: z.string().min(1).optional(),
  catalogLocationId: z.string().min(1).optional(),
  source: selectionSourceSchema.optional(),
  assigned_membership_ids: z.array(z.string()).max(8).optional(),
  assignedMembershipIds: z.array(z.string()).max(8).optional(),
  position: z.number().int().min(0).max(80).optional(),
});

locationsRouter.post("/selections", async (req: AuthedRequest, res) => {
  const tripId = req.params.tripId!;
  const access = await assertTripMember(tripId, req.user!.sub, "route:write");
  if (!access) return res.status(404).json({ error: "Trip not found" });
  const parsed = addSelectionSchema.safeParse(req.body);
  const catalogLocationId = parsed.success
    ? parsed.data.catalog_location_id ?? parsed.data.catalogLocationId
    : null;
  if (!parsed.success || !catalogLocationId) {
    return res.status(400).json({ error: "Invalid payload", code: "ACTIVITY_PAYLOAD_INVALID" });
  }
  try {
    const maxSelections = await routeSelectionLimitForUser(req.user!.sub, tripId);
    const selection = await changeTripSelections(tripId, access.trip, async (client) => {
      const row = await addActivitySelectionInTx(client, {
        tripId,
        catalogLocationId,
        actorUserId: req.user!.sub,
        actorRole: access.role === "organizer" ? "organizer" : "member",
        source: (parsed.data.source ?? "manual") as ActivitySelectionSource,
        assignedMembershipIds:
          parsed.data.assigned_membership_ids ?? parsed.data.assignedMembershipIds,
        maxSelections,
        position: parsed.data.position,
      });
      return { value: row, changed: true };
    });
    return res.status(201).json({ selection, snapshot: await loadLocationsSection(tripId) });
  } catch (error) {
    return sendSelectionError(res, error);
  }
});

const updateSelectionSchema = z.object({
  revision: z.number().int().positive(),
  status: z.enum(["planned", "confirmed", "completed", "cancelled"]).optional(),
  day: z.number().int().min(1).max(60).nullable().optional(),
  start_time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).nullable().optional(),
  startTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).nullable().optional(),
  assigned_membership_ids: z.array(z.string()).max(8).optional(),
  assignedMembershipIds: z.array(z.string()).max(8).optional(),
});

locationsRouter.patch("/selections/:selectionId", async (req: AuthedRequest, res) => {
  const tripId = req.params.tripId!;
  const access = await assertTripMember(tripId, req.user!.sub, "route:write");
  if (!access) return res.status(404).json({ error: "Trip not found" });
  const parsed = updateSelectionSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: "Invalid payload", code: "ACTIVITY_PAYLOAD_INVALID" });
  }
  try {
    const selection = await changeTripSelections(tripId, access.trip, async (client) => {
      const row = await updateActivitySelectionInTx(client, {
        tripId,
        selectionId: req.params.selectionId,
        actorUserId: req.user!.sub,
        actorRole: access.role === "organizer" ? "organizer" : "member",
        revision: parsed.data.revision,
        status: parsed.data.status,
        day: parsed.data.day,
        startTime: parsed.data.start_time !== undefined
          ? parsed.data.start_time
          : parsed.data.startTime,
        assignedMembershipIds:
          parsed.data.assigned_membership_ids ?? parsed.data.assignedMembershipIds,
      });
      return { value: row, changed: true };
    });
    return res.json({ selection, snapshot: await loadLocationsSection(tripId) });
  } catch (error) {
    return sendSelectionError(res, error);
  }
});

const reorderSelectionSchema = z.object({
  items: z.array(z.object({
    selection_id: z.string().min(1).optional(),
    selectionId: z.string().min(1).optional(),
    revision: z.number().int().positive(),
  })).min(1).max(80),
});

locationsRouter.post("/selections/reorder", async (req: AuthedRequest, res) => {
  const tripId = req.params.tripId!;
  const access = await assertTripMember(tripId, req.user!.sub, "route:write");
  if (!access) return res.status(404).json({ error: "Trip not found" });
  if (access.role !== "organizer") {
    return res.status(403).json({
      error: "Only the organizer can reorder the shared activity list",
      code: "ACTIVITY_REORDER_ORGANIZER_ONLY",
    });
  }
  const parsed = reorderSelectionSchema.safeParse(req.body);
  if (!parsed.success || parsed.data.items.some((item) => !(item.selection_id ?? item.selectionId))) {
    return res.status(400).json({ error: "Invalid payload", code: "ACTIVITY_PAYLOAD_INVALID" });
  }
  try {
    await changeTripSelections(tripId, access.trip, async (client) => {
      const current = await listActivitySelectionsInTx(client, tripId, true);
      const byId = new Map(current.map((row) => [row.selection_id, row]));
      const requestedIds = parsed.data.items.map((item) => item.selection_id ?? item.selectionId!);
      if (requestedIds.length !== current.length || new Set(requestedIds).size !== current.length) {
        throw new ActivitySelectionError(409, "ACTIVITY_REORDER_STALE", "Activity list changed", current);
      }
      for (const item of parsed.data.items) {
        const row = byId.get(item.selection_id ?? item.selectionId!);
        if (!row || row.revision !== item.revision) {
          throw new ActivitySelectionError(409, "ACTIVITY_REVISION_CONFLICT", "Activity selection changed", row ?? current);
        }
      }
      await applyActivitySelectionDiffInTx(client, {
        tripId,
        actorUserId: req.user!.sub,
        source: "manual",
        orderedCatalogIds: requestedIds.map((id) => byId.get(id)!.catalog_location_id),
      });
      return { value: null, changed: true };
    });
    return res.json(await loadLocationsSection(tripId));
  } catch (error) {
    return sendSelectionError(res, error);
  }
});

locationsRouter.delete("/selections/:selectionId", async (req: AuthedRequest, res) => {
  const tripId = req.params.tripId!;
  const access = await assertTripMember(tripId, req.user!.sub, "route:write");
  if (!access) return res.status(404).json({ error: "Trip not found" });
  const revision = Number(req.query.revision ?? req.body?.revision);
  if (!Number.isInteger(revision) || revision < 1) {
    return res.status(400).json({ error: "revision is required", code: "ACTIVITY_REVISION_REQUIRED" });
  }
  try {
    await changeTripSelections(tripId, access.trip, async (client) => {
      await removeActivitySelectionInTx(client, {
        tripId,
        selectionId: req.params.selectionId,
        actorUserId: req.user!.sub,
        actorRole: access.role === "organizer" ? "organizer" : "member",
        revision,
      });
      return { value: null, changed: true };
    });
    return res.status(204).end();
  } catch (error) {
    return sendSelectionError(res, error);
  }
});
