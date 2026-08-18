import { query, withTransaction } from "../db.js";
import type { DbClient } from "../db.js";
import { catalogPhotoPublicPath } from "../catalog/photos.js";
import { LEGACY_CATEGORY_GROUPS, isPhotoPublishable, publicRating, validatePublicRemoteUrl } from "../catalog/contracts.js";
import { PUBLIC_TOURIST_CANONICAL_SQL } from "../catalog/publicPolicy.js";
import { defaultTripCreationState } from "../trips/creationState.js";
import { seedTripWorkspace } from "../trips/onboarding.js";
import { addActivitySelectionInTx } from "../trips/activitySelections.js";
import { rebuildRouteFromLocationSelectionsInTx } from "../trips/routeFromSelections.js";
import {
  isGuestPoiInsideBelarus,
  type GuestPlannerInput,
} from "./contracts.js";

type CatalogRow = {
  id: string;
  name: string;
  name_ru: string | null;
  name_en: string | null;
  name_be: string | null;
  name_zh: string | null;
  description: string;
  category: string;
  rating: string;
  rating_source_url: string | null;
  rating_scale: string | null;
  rating_count: number | null;
  duration: string;
  duration_source: string | null;
  lat: string;
  lng: string;
  city: string | null;
  region: string | null;
  entry_fee: string | null;
  price_details: string | null;
  entry_fee_source_url: string | null;
  entry_fee_source_reference: string | null;
  source_url: string | null;
  photo_stored: boolean | null;
  photo_attribution: string | null;
  photo_license_code: string | null;
  photo_source_page_url: string | null;
  photo_verified_at: Date | string | null;
  photo_is_approved: boolean | null;
  total_count?: string;
};

export type GuestPlannerPlace = {
  id: string;
  name: string;
  names: { ru: string; en: string; be: string; zh: string };
  description: string;
  category: "culture" | "nature" | "food" | "entertainment";
  rating: number | null;
  duration: string | null;
  coordinates: [number, number];
  city: string | null;
  region: string | null;
  entryFee: number | null;
  priceDetails: string | null;
  isFree: boolean;
  image: string | null;
  sourceUrl: string | null;
};

export type GuestRoutePreview = {
  status: "ready" | "degraded";
  geometry: [number, number][] | null;
  distanceMeters: number | null;
  durationSeconds: number | null;
  source: "osrm" | null;
  updatedAt: string;
  error: "ROUTING_PROVIDER_UNAVAILABLE" | "DEPARTURE_NOT_RESOLVED" | null;
  suggestedMode: "walk" | "drive";
};

const CATEGORY_GROUPS: Record<string, readonly string[]> = LEGACY_CATEGORY_GROUPS;

const GUEST_PUBLISHABLE_PHOTO_SQL = `(lcp.catalog_id IS NOT NULL
  AND lcp.is_approved = true
  AND lcp.attribution IS NOT NULL AND btrim(lcp.attribution) <> ''
  AND lower(regexp_replace(btrim(lcp.license_code), '[ _]+', '-', 'g')) = ANY(ARRAY[
    'cc0','cc0-1.0','cc-by-2.0','cc-by-3.0','cc-by-4.0',
    'cc-by-sa-2.0','cc-by-sa-3.0','cc-by-sa-4.0','public-domain','proprietary-approved'
  ]::text[])
  AND lcp.source_page_url IS NOT NULL AND btrim(lcp.source_page_url) <> ''
  AND lcp.verified_at IS NOT NULL)`;


function safeSourceUrl(value: string | null): string | null {
  if (!value) return null;
  try { return validatePublicRemoteUrl(value).toString(); } catch { return null; }
}

const DESTINATION_ALIASES: Record<string, string[]> = {
  minsk: ["минск", "minsk", "мінск", "明斯克"],
  "minsk-region": ["минская", "minsk region", "мінская", "明斯克州"],
  "brest-region": ["брестская", "brest region", "брэсцкая", "布列斯特州"],
  "grodno-region": ["гродненская", "grodno region", "гродзенская", "格罗德诺州"],
  "vitebsk-region": ["витебская", "vitebsk region", "віцебская", "维捷布斯克州"],
  "gomel-region": ["гомельская", "gomel region", "гомельская", "戈梅利州"],
  "mogilev-region": ["могилевская", "могилёвская", "mogilev region", "магілёўская", "莫吉廖夫州"],
};

function plainText(value: string | null | undefined, max = 600): string {
  return String(value ?? "")
    .replace(/<[^>]*>/g, " ")
    .replace(/&nbsp;|&#160;/gi, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max);
}

function normalizedCategory(value: string): GuestPlannerPlace["category"] {
  for (const [group, values] of Object.entries(CATEGORY_GROUPS)) {
    if (values.includes(value)) return group as GuestPlannerPlace["category"];
  }
  return "culture";
}

function catalogNames(row: CatalogRow): GuestPlannerPlace["names"] {
  const ru = plainText(row.name_ru || row.name, 160);
  return {
    ru,
    en: plainText(row.name_en || ru, 160),
    be: plainText(row.name_be || ru, 160),
    zh: plainText(row.name_zh || ru, 160),
  };
}

function mapCatalogRow(row: CatalogRow, locale: GuestPlannerInput["locale"] = "ru"): GuestPlannerPlace {
  const names = catalogNames(row);
  const hasVerifiedPrice = Boolean(row.entry_fee_source_url || row.entry_fee_source_reference);
  const entryFee = hasVerifiedPrice && row.entry_fee != null ? Number(row.entry_fee) : null;
  const photoPublishable = Boolean(row.photo_stored) && isPhotoPublishable({
    approved: Boolean(row.photo_is_approved),
    attribution: row.photo_attribution,
    licenseCode: row.photo_license_code,
    sourceUrl: row.photo_source_page_url,
    verifiedAt: row.photo_verified_at,
  });
  return {
    id: row.id,
    name: names[locale],
    names,
    description: plainText(row.description),
    category: normalizedCategory(row.category),
    rating: publicRating({
      value: Number(row.rating),
      sourceUrl: row.rating_source_url,
      scale: row.rating_scale == null ? null : Number(row.rating_scale),
      count: row.rating_count,
    }),
    duration: row.duration_source ? plainText(row.duration, 80) || null : null,
    coordinates: [Number(row.lat), Number(row.lng)],
    city: plainText(row.city, 120) || null,
    region: plainText(row.region, 120) || null,
    entryFee: Number.isFinite(entryFee) ? entryFee : null,
    priceDetails: plainText(row.price_details, 500) || null,
    isFree: entryFee === 0,
    image: photoPublishable ? catalogPhotoPublicPath(row.id) : null,
    sourceUrl: safeSourceUrl(row.source_url),
  };
}

function destinationCondition(destination: string, params: unknown[]): string | null {
  if (destination === "belarus") return null;
  const aliases = DESTINATION_ALIASES[destination];
  if (!aliases) return "FALSE";
  params.push(aliases.map((alias) => `%${alias}%`));
  const index = params.length;
  if (destination === "minsk") {
    return `(lower(COALESCE(lc.city, '')) LIKE ANY($${index}::text[]))`;
  }
  return `(lower(COALESCE(lc.region, '')) LIKE ANY($${index}::text[]))`;
}

export async function listGuestPlannerCatalog(options: {
  destination: string;
  categories: string[];
  q: string;
  city: string;
  freeOnly: boolean;
  page: number;
  limit: number;
  locale: GuestPlannerInput["locale"];
}): Promise<{ items: GuestPlannerPlace[]; cities: string[]; total: number; page: number; limit: number; totalPages: number }> {
  const params: unknown[] = [];
  const conditions = [
    "lc.is_active = true",
    "lc.content_status = 'published'",
    "lc.lat BETWEEN 51.2 AND 56.2",
    "lc.lng BETWEEN 23.1 AND 32.9",
    PUBLIC_TOURIST_CANONICAL_SQL,
    GUEST_PUBLISHABLE_PHOTO_SQL,
  ];
  const destination = destinationCondition(options.destination, params);
  if (destination) conditions.push(destination);

  const rawCategories = options.categories.flatMap((category) => CATEGORY_GROUPS[category] ?? []);
  if (rawCategories.length > 0) {
    params.push([...new Set(rawCategories)]);
    conditions.push(`lc.category = ANY($${params.length}::text[])`);
  }
  if (options.freeOnly) conditions.push("lc.entry_fee = 0 AND (lc.entry_fee_source_url IS NOT NULL OR lc.entry_fee_source_reference IS NOT NULL)");

  const cityFilterParams = [...params];
  const cityFilterWhere = conditions.join(" AND ");

  if (options.city) {
    params.push(options.city);
    conditions.push(`lc.city = $${params.length}`);
  }
  if (options.q) {
    params.push(`%${options.q.replace(/[%_\\]/g, "")}%`);
    const index = params.length;
    conditions.push(`(lc.name ILIKE $${index} OR lc.name_ru ILIKE $${index} OR lc.name_en ILIKE $${index} OR lc.name_be ILIKE $${index} OR lc.name_zh ILIKE $${index} OR lc.city ILIKE $${index} OR lc.region ILIKE $${index})`);
  }

  const offset = (options.page - 1) * options.limit;
  params.push(options.limit, offset);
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
    `SELECT lc.id, lc.name, lc.name_ru, lc.name_en, lc.name_be, lc.name_zh,
            lc.description, lc.category, lc.rating, lc.rating_source_url, lc.rating_scale, lc.rating_count,
            lc.duration, lc.duration_source, lc.lat, lc.lng,
            lc.city, lc.region, lc.entry_fee, lc.price_details, lc.entry_fee_source_url, lc.entry_fee_source_reference, lc.source_url,
            (lcp.catalog_id IS NOT NULL) AS photo_stored, lcp.attribution AS photo_attribution,
            lcp.license_code AS photo_license_code, lcp.source_page_url AS photo_source_page_url,
            lcp.verified_at AS photo_verified_at, lcp.is_approved AS photo_is_approved,
            COUNT(*) OVER()::text AS total_count
     FROM location_catalog lc
     LEFT JOIN location_catalog_photos lcp ON lcp.catalog_id = lc.id
     WHERE ${conditions.join(" AND ")}
     ORDER BY lc.category ASC, COALESCE(lc.city, '') ASC, lc.name ASC, lc.id ASC
     LIMIT $${params.length - 1} OFFSET $${params.length}`,
    params,
  );
  const total = Number(rows[0]?.total_count ?? 0);
  return {
    items: rows.map((row) => mapCatalogRow(row, options.locale)),
    cities: cityRows.map((row) => row.city),
    total,
    page: options.page,
    limit: options.limit,
    totalPages: total > 0 ? Math.ceil(total / options.limit) : 0,
  };
}

export async function loadGuestPlannerPlaces(input: GuestPlannerInput): Promise<GuestPlannerPlace[]> {
  const rows = await query<CatalogRow>(
    `SELECT lc.id, lc.name, lc.name_ru, lc.name_en, lc.name_be, lc.name_zh,
            lc.description, lc.category, lc.rating, lc.rating_source_url, lc.rating_scale, lc.rating_count,
            lc.duration, lc.duration_source, lc.lat, lc.lng,
            lc.city, lc.region, lc.entry_fee, lc.price_details, lc.entry_fee_source_url, lc.entry_fee_source_reference, lc.source_url,
            (lcp.catalog_id IS NOT NULL) AS photo_stored, lcp.attribution AS photo_attribution,
            lcp.license_code AS photo_license_code, lcp.source_page_url AS photo_source_page_url,
            lcp.verified_at AS photo_verified_at, lcp.is_approved AS photo_is_approved
     FROM location_catalog lc
     LEFT JOIN location_catalog_photos lcp ON lcp.catalog_id = lc.id
     WHERE lc.is_active = true AND lc.content_status = 'published' AND ${PUBLIC_TOURIST_CANONICAL_SQL} AND lc.id = ANY($1::text[])
     ORDER BY array_position($1::text[], lc.id)`,
    [input.poiIds],
  );
  if (rows.length !== input.poiIds.length) throw new Error("GUEST_PLANNER_POI_NOT_FOUND");
  const places = rows.map((row) => mapCatalogRow(row, input.locale));
  if (places.some((place) => !isGuestPoiInsideBelarus(...place.coordinates))) {
    throw new Error("GUEST_PLANNER_FOREIGN_POI");
  }
  if (input.destination !== "belarus") {
    const aliases = DESTINATION_ALIASES[input.destination] ?? [];
    const matches = (place: GuestPlannerPlace) => {
      const field = input.destination === "minsk" ? place.city : place.region;
      const normalized = String(field ?? "").toLowerCase();
      return aliases.some((alias) => normalized.includes(alias));
    };
    if (places.some((place) => !matches(place))) throw new Error("GUEST_PLANNER_DESTINATION_MISMATCH");
  }
  if (input.budget === 0 && places.some((place) => !place.isFree)) {
    throw new Error("GUEST_PLANNER_ZERO_BUDGET_PAID_POI");
  }
  return places;
}

async function geocodeDeparture(label: string): Promise<{ lat: number; lng: number } | null> {
  const base = (process.env.NOMINATIM_BASE ?? "https://nominatim.openstreetmap.org").replace(/\/$/, "");
  const url = `${base}/search?${new URLSearchParams({ q: label, format: "json", addressdetails: "1", limit: "3" }).toString()}`;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8_000);
  try {
    const response = await fetch(url, {
      headers: { "User-Agent": process.env.NOMINATIM_USER_AGENT ?? "Vandrouka/1.0 (contact@vandrouka.by)", Accept: "application/json" },
      signal: controller.signal,
    });
    if (!response.ok) return null;
    const rows = await response.json() as Array<{ lat?: string; lon?: string }>;
    const hit = rows.find((row) => Number.isFinite(Number(row.lat)) && Number.isFinite(Number(row.lon)));
    if (!hit) return null;
    const lat = Number(hit.lat);
    const lng = Number(hit.lon);
    if (lat === 0 && lng === 0) return null;
    return { lat, lng };
  } catch {
    return null;
  } finally {
    clearTimeout(timeout);
  }
}

export async function resolveGuestDeparture(input: GuestPlannerInput): Promise<GuestPlannerInput> {
  if (input.departure.lat !== undefined && input.departure.lng !== undefined) return input;
  const coordinates = await geocodeDeparture(input.departure.label);
  if (!coordinates) return input;
  return {
    ...input,
    departure: { ...input.departure, ...coordinates },
  };
}

export async function buildGuestRoutePreview(
  input: GuestPlannerInput,
  places: GuestPlannerPlace[],
  options: { forceProviderFailure?: boolean } = {},
): Promise<GuestRoutePreview> {
  const updatedAt = new Date().toISOString();
  const departure = input.departure;
  if (departure.lat === undefined || departure.lng === undefined) {
    return { status: "degraded", geometry: null, distanceMeters: null, durationSeconds: null, source: null, updatedAt, error: "DEPARTURE_NOT_RESOLVED", suggestedMode: input.budget === 0 ? "walk" : "drive" };
  }
  if (options.forceProviderFailure) {
    return { status: "degraded", geometry: null, distanceMeters: null, durationSeconds: null, source: null, updatedAt, error: "ROUTING_PROVIDER_UNAVAILABLE", suggestedMode: input.budget === 0 ? "walk" : "drive" };
  }

  const points = [{ lat: departure.lat, lng: departure.lng }, ...places.map((place) => ({ lat: place.coordinates[0], lng: place.coordinates[1] }))];
  const coordinates = points.map((point) => `${point.lng},${point.lat}`).join(";");
  const base = (process.env.OSRM_BASE ?? "https://router.project-osrm.org").replace(/\/$/, "");
  const url = `${base}/route/v1/driving/${coordinates}?overview=full&geometries=geojson&steps=false`;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 10_000);
  try {
    const response = await fetch(url, { signal: controller.signal, headers: { Accept: "application/json" } });
    if (!response.ok) throw new Error("provider response");
    const body = await response.json() as { routes?: Array<{ distance?: number; duration?: number; geometry?: { coordinates?: [number, number][] } }> };
    const route = body.routes?.[0];
    const rawGeometry = route?.geometry?.coordinates;
    if (!route || !Array.isArray(rawGeometry) || rawGeometry.length < 2 || !Number.isFinite(route.distance) || !Number.isFinite(route.duration)) {
      throw new Error("provider payload");
    }
    const geometry = rawGeometry.map(([lng, lat]) => [lat, lng] as [number, number]);
    if (geometry.some(([lat, lng]) => !Number.isFinite(lat) || !Number.isFinite(lng) || (lat === 0 && lng === 0))) {
      throw new Error("provider geometry");
    }
    return {
      status: "ready",
      geometry,
      distanceMeters: Number(route.distance),
      durationSeconds: Number(route.duration),
      source: "osrm",
      updatedAt,
      error: null,
      suggestedMode: input.budget === 0 ? "walk" : "drive",
    };
  } catch {
    return { status: "degraded", geometry: null, distanceMeters: null, durationSeconds: null, source: null, updatedAt, error: "ROUTING_PROVIDER_UNAVAILABLE", suggestedMode: input.budget === 0 ? "walk" : "drive" };
  } finally {
    clearTimeout(timeout);
  }
}

function importedTripName(input: GuestPlannerInput, places: GuestPlannerPlace[]): string {
  const prefix = { ru: "Маршрут", en: "Route", be: "Маршрут", zh: "路线" }[input.locale];
  return `${prefix}: ${places[0]?.city || places[0]?.region || places[0]?.name || "Belarus"}`.slice(0, 160);
}

function routeDay(index: number, input: GuestPlannerInput): number {
  const days = Math.max(1, Math.round((Date.parse(`${input.endDate}T00:00:00Z`) - Date.parse(`${input.startDate}T00:00:00Z`)) / 86_400_000) + 1);
  return Math.min(index + 1, days);
}

async function insertImportedTrip(
  client: DbClient,
  userId: string,
  input: GuestPlannerInput,
  places: GuestPlannerPlace[],
): Promise<void> {
  const workspaceMode = input.travelers > 1 ? "group" : "solo";
  const creationState = defaultTripCreationState({
    onboardingCompleted: true,
    step: "complete",
    tripType: workspaceMode,
    budgetMode: "use-budget",
    budgetAmount: input.budget,
    budgetCurrency: "BYN",
    departureLocation: {
      label: input.departure.label,
      city: input.departure.city || input.departure.label,
      country: input.departure.country || "",
      source: "guest-planner",
      lat: input.departure.lat,
      lng: input.departure.lng,
    },
    selectedTripGoal: input.interests[0] ?? "culture",
    selectedTripGoals: input.interests,
    travelDates: { departureDate: input.startDate, returnDate: input.endDate, flexibleDates: false },
    routePlanning: {
      routeInitialized: true,
      selectedRouteStops: places.map((place, index) => ({
        id: place.id,
        placeId: place.id,
        name: place.name,
        coordinates: place.coordinates,
        day: routeDay(index, input),
        type: "attraction",
      })),
      servicePlaceIds: [],
      recommendedPlaceIds: places.map((place) => place.id),
      selectedPlaceModalId: null,
      lastAlesyaQuery: "",
    },
    transport: { preferredTransport: input.budget === 0 ? "walk" : "car", segments: [] },
  });
  const routeJson = {
    destination: input.destination,
    departure: {
      name: input.departure.label,
      country: input.departure.country,
      coordinates: input.departure.lat !== undefined && input.departure.lng !== undefined
        ? [input.departure.lat, input.departure.lng]
        : null,
      kind: "departure",
    },
    points: places.map((place) => ({ id: place.id, name: place.name, coordinates: place.coordinates, kind: "attraction" })),
    source: "guest-planner",
  };
  const name = importedTripName(input, places);
  await client.query(
    `INSERT INTO trips (id, owner_id, name, description, note, start_date, end_date, total_budget, currency, workspace_mode, route_json, creation_state_json, created_at, updated_at)
     VALUES ($1, $2, $3, '', '', $4, $5, $6, 'BYN', $7, $8::jsonb, $9::jsonb, now(), now())`,
    [input.draftId, userId, name, input.startDate, input.endDate, input.budget, workspaceMode, JSON.stringify(routeJson), JSON.stringify(creationState)],
  );
  const organizerMembership = await client.query<{ membership_id: string }>(
    `INSERT INTO trip_members (trip_id, user_id, role, joined_at, status)
     VALUES ($1, $2, 'organizer', now(), 'ready')
     RETURNING membership_id`,
    [input.draftId, userId],
  );
  const organizerMembershipId = organizerMembership.rows[0]?.membership_id;
  if (!organizerMembershipId) throw new Error("GUEST_PLANNER_IMPORT_MEMBERSHIP_FAILED");
  await client.query("SAVEPOINT guest_import_workspace_seed");
  try {
    await seedTripWorkspace(client, input.draftId, userId, name);
    await client.query("RELEASE SAVEPOINT guest_import_workspace_seed");
  } catch (error) {
    // A failed SQL statement aborts a PostgreSQL transaction until it is rolled
    // back. Keep optional workspace seeding from poisoning the whole import.
    await client.query("ROLLBACK TO SAVEPOINT guest_import_workspace_seed");
    await client.query("RELEASE SAVEPOINT guest_import_workspace_seed");
    console.warn("[guest-planner] workspace seed skipped during import", error);
  }

  for (const place of places) {
    await addActivitySelectionInTx(client, {
      tripId: input.draftId,
      catalogLocationId: place.id,
      actorUserId: userId,
      actorRole: "organizer",
      source: "import",
      assignedMembershipIds: [organizerMembershipId],
    });
  }

  const assignmentCheck = await client.query<{ count: string }>(
    `SELECT COUNT(*)::text AS count
     FROM trip_location_selections
     WHERE trip_id = $1 AND $2 = ANY(assigned_membership_ids)`,
    [input.draftId, organizerMembershipId],
  );
  if (Number(assignmentCheck.rows[0]?.count ?? 0) !== places.length) {
    throw new Error("GUEST_PLANNER_IMPORT_ASSIGNMENT_FAILED");
  }

  await rebuildRouteFromLocationSelectionsInTx(client, input.draftId);
}

export async function importGuestPlannerTrip(
  userId: string,
  input: GuestPlannerInput,
  places: GuestPlannerPlace[],
): Promise<{ tripId: string; created: boolean }> {
  return withTransaction(async (client) => {
    // A missing trip row cannot be locked with SELECT ... FOR UPDATE. This
    // transaction lock serializes concurrent imports for the same signed draft.
    await client.query("SELECT pg_advisory_xact_lock(hashtext($1))", [input.draftId]);
    const existing = await client.query<{ owner_id: string }>(
      "SELECT owner_id FROM trips WHERE id = $1 FOR UPDATE",
      [input.draftId],
    );
    if (existing.rows[0]) {
      if (existing.rows[0].owner_id !== userId) throw new Error("GUEST_PLANNER_IMPORT_CONFLICT");
      return { tripId: input.draftId, created: false };
    }
    await insertImportedTrip(client, userId, input, places);
    return { tripId: input.draftId, created: true };
  });
}
