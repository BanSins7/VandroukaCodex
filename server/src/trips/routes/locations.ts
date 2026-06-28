import { Router } from "express";
import { z } from "zod";
import { query, withTransaction } from "../../db.js";
import type { AuthedRequest } from "../../auth/middleware.js";
import { optionalAuth, requireAuth } from "../../auth/middleware.js";
import { assertTripMember } from "../access.js";
import { touchTrip } from "../onboarding.js";
import { rebuildRouteFromLocationSelectionsInTx } from "../routeFromSelections.js";
import { rebuildCalendarFromRouteInTx } from "../calendarFromRoute.js";
import { hub } from "../../ws/hub.js";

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
  name_en: string | null;
  total_count?: string;
};

function mapCatalogRow(r: CatalogRow) {
  return {
    id: r.id,
    nameKey: r.name_key,
    name: r.name,
    descriptionKey: r.description_key,
    description: r.description,
    category: r.category,
    rating: Number(r.rating),
    priceKey: r.price_key ?? undefined,
    price: r.price,
    durationKey: r.duration_key ?? undefined,
    duration: r.duration,
    image: r.image,
    coordinates: [Number(r.lat), Number(r.lng)] as [number, number],
    city: r.city ?? undefined,
    region: r.region ?? undefined,
    sourceCategory: r.source_category ?? undefined,
    entryFee: r.entry_fee != null ? Number(r.entry_fee) : undefined,
    workingHours: r.working_hours ?? undefined,
    bestSeason: r.best_season ?? undefined,
    nameEn: r.name_en ?? undefined,
  };
}

catalogRouter.get("/", optionalAuth, async (req, res) => {
  const category = typeof req.query.category === "string" ? req.query.category : null;
  const q = typeof req.query.q === "string" ? req.query.q.trim().slice(0, 120) : "";
  const page = Math.max(1, Number.parseInt(String(req.query.page ?? "1"), 10) || 1);
  const limit = Math.min(48, Math.max(1, Number.parseInt(String(req.query.limit ?? "24"), 10) || 24));
  const offset = (page - 1) * limit;

  const params: unknown[] = [];
  const conditions = ["is_active = true"];

  if (category && category !== "all") {
    params.push(category);
    conditions.push(`category = $${params.length}`);
  }

  if (q) {
    params.push(`%${q.replace(/[%_\\]/g, "")}%`);
    const idx = params.length;
    conditions.push(
      `(name ILIKE $${idx} OR description ILIKE $${idx} OR city ILIKE $${idx} OR region ILIKE $${idx} OR name_en ILIKE $${idx})`
    );
  }

  const where = conditions.join(" AND ");
  params.push(limit, offset);

  const rows = await query<CatalogRow>(
    `SELECT id, name_key, name, description_key, description, category, rating,
            price_key, price, duration_key, duration, image, lat, lng,
            city, region, source_category, entry_fee, working_hours, best_season, name_en,
            COUNT(*) OVER()::text AS total_count
     FROM location_catalog
     WHERE ${where}
     ORDER BY rating DESC, name ASC
     LIMIT $${params.length - 1} OFFSET $${params.length}`,
    params
  );

  const total = Number(rows[0]?.total_count ?? 0);
  const totalPages = total > 0 ? Math.ceil(total / limit) : 0;

  res.json({
    items: rows.map(mapCatalogRow),
    total,
    page,
    limit,
    totalPages,
  });
});

export const locationsRouter = Router({ mergeParams: true });
locationsRouter.use(requireAuth);

locationsRouter.get("/", async (req: AuthedRequest, res) => {
  const tripId = req.params.tripId!;
  const access = await assertTripMember(tripId, req.user!.sub);
  if (!access) return res.status(404).json({ error: "Trip not found" });

  const selected = await query<{
    catalog_location_id: string;
    lat: string;
    lng: string;
    name: string;
    description: string;
    estimated_time: string | null;
  }>(
    `SELECT catalog_location_id, lat, lng, name, description, estimated_time
     FROM trip_location_selections WHERE trip_id = $1 ORDER BY created_at ASC`,
    [tripId]
  );

  res.json({
    selected: selected.map((s) => ({
      id: s.catalog_location_id,
      name: s.name,
      description: s.description,
      coordinates: [Number(s.lat), Number(s.lng)] as [number, number],
      estimatedTime: s.estimated_time ?? undefined,
    })),
    catalog_version: "2024-06",
  });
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
          `SELECT id, lat, lng, name, description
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
    hub.broadcast(tripId, { type: "route_updated" });
    hub.broadcast(tripId, { type: "calendar_updated" });
    res.status(204).end();
  } catch (err) {
    console.error("[locations] save selections failed:", err);
    res.status(500).json({ error: "Failed to save location selections" });
  }
});
