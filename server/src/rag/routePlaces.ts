import { query } from "../db.js";

export type RoutePlace = {
  id: string;
  name: string;
  nameEn: string | null;
  description: string;
  category: string;
  sourceCategory: string | null;
  rating: number;
  price: string;
  duration: string;
  image: string;
  coordinates: [number, number];
  city: string | null;
  region: string | null;
  entryFee: number | null;
  workingHours: string | null;
  bestSeason: string | null;
  score: number;
};

type RoutePlaceRow = {
  id: string;
  name: string;
  name_en: string | null;
  description: string;
  category: string;
  source_category: string | null;
  rating: string;
  price: string;
  duration: string;
  image: string;
  lat: string;
  lng: string;
  city: string | null;
  region: string | null;
  entry_fee: string | null;
  working_hours: string | null;
  best_season: string | null;
  score: string | number | null;
};

function mapRow(row: RoutePlaceRow): RoutePlace {
  return {
    id: row.id,
    name: row.name,
    nameEn: row.name_en,
    description: row.description,
    category: row.category,
    sourceCategory: row.source_category,
    rating: Number(row.rating),
    price: row.price,
    duration: row.duration,
    image: row.image,
    coordinates: [Number(row.lat), Number(row.lng)],
    city: row.city,
    region: row.region,
    entryFee: row.entry_fee != null ? Number(row.entry_fee) : null,
    workingHours: row.working_hours,
    bestSeason: row.best_season,
    score: Number(row.score ?? 0),
  };
}

function sanitizeLike(queryText: string): string {
  return `%${queryText.trim().replace(/[%_\\]/g, "")}%`;
}

export async function retrieveRoutePlacesOnly(
  queryText: string,
  options: { limit?: number; includeIds?: string[] } = {}
): Promise<RoutePlace[]> {
  const limit = Math.min(Math.max(options.limit ?? 24, 1), 80);
  const trimmed = queryText.trim();
  const includeIds = [...new Set(options.includeIds ?? [])].slice(0, 40);
  const rowsById = new Map<string, RoutePlaceRow>();

  if (includeIds.length) {
    const rows = await query<RoutePlaceRow>(
      `SELECT id, name, name_en, description, category, source_category,
              rating::text, price, duration, image, lat::text, lng::text,
              city, region, entry_fee::text, working_hours, best_season,
              2.0 AS score
       FROM location_catalog
       WHERE is_active = true AND id = ANY($1::text[])`,
      [includeIds]
    );
    rows.forEach((row) => rowsById.set(row.id, row));
  }

  if (trimmed) {
    const rows = await query<RoutePlaceRow>(
      `SELECT id, name, name_en, description, category, source_category,
              rating::text, price, duration, image, lat::text, lng::text,
              city, region, entry_fee::text, working_hours, best_season,
              CASE
                WHEN name ILIKE $1 OR name_en ILIKE $1 THEN 1.0
                WHEN city ILIKE $1 OR region ILIKE $1 OR source_category ILIKE $1 THEN 0.7
                WHEN description ILIKE $1 THEN 0.35
                ELSE 0.1
              END AS score
       FROM location_catalog
       WHERE is_active = true
         AND (name ILIKE $1 OR name_en ILIKE $1 OR description ILIKE $1 OR city ILIKE $1 OR region ILIKE $1 OR source_category ILIKE $1)
       ORDER BY score DESC, rating DESC, name ASC
       LIMIT $2`,
      [sanitizeLike(trimmed), limit]
    );
    rows.forEach((row) => rowsById.set(row.id, row));
  }

  if (rowsById.size === 0) {
    const rows = await query<RoutePlaceRow>(
      `SELECT id, name, name_en, description, category, source_category,
              rating::text, price, duration, image, lat::text, lng::text,
              city, region, entry_fee::text, working_hours, best_season,
              0.1 AS score
       FROM location_catalog
       WHERE is_active = true
       ORDER BY rating DESC, name ASC
       LIMIT $1`,
      [limit]
    );
    rows.forEach((row) => rowsById.set(row.id, row));
  }

  return [...rowsById.values()]
    .map(mapRow)
    .sort((a, b) => b.score - a.score || b.rating - a.rating || a.name.localeCompare(b.name))
    .slice(0, limit);
}
