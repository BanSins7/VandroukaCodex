import { query } from "../db.js";
import { haversineKm, proximityScore } from "../lib/geo.js";
import { publicRating } from "../catalog/contracts.js";
import { PUBLIC_TOURIST_CANONICAL_SQL } from "../catalog/publicPolicy.js";

export type RoutePlace = {
  id: string;
  name: string;
  displayName: string;
  names: { ru: string; en: string; be: string; zh: string };
  nameEn: string | null;
  description: string;
  category: string;
  sourceCategory: string | null;
  rating: number | null;
  price: string | null;
  duration: string | null;
  image: string;
  coordinates: [number, number];
  city: string | null;
  region: string | null;
  entryFee: number | null;
  workingHours: string | null;
  bestSeason: string | null;
  themeTags: string[];
  aliases: string[];
  unescoStatus: string | null;
  protectedAreaTags: string[];
  score: number;
};

type RoutePlaceRow = {
  id: string;
  name: string;
  name_ru: string | null;
  name_en: string | null;
  name_be: string | null;
  name_zh: string | null;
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
  theme_tags: string[] | null;
  aliases: string[] | null;
  unesco_status: string | null;
  protected_area_tags: string[] | null;
  rating_source_url: string | null;
  rating_scale: string | null;
  rating_count: number | null;
  duration_source: string | null;
  entry_fee_source_url: string | null;
  entry_fee_source_reference: string | null;
  entry_fee_verified_at: Date | string | null;
  working_hours_source_url: string | null;
  working_hours_verified_at: Date | string | null;
  score: string | number | null;
};

function mapRow(row: RoutePlaceRow): RoutePlace {
  const ru = row.name_ru || row.name;
  const en = row.name_en || ru;
  const be = row.name_be || ru;
  const zh = row.name_zh || ru;
  return {
    id: row.id,
    name: ru,
    displayName: ru,
    names: { ru, en, be, zh },
    nameEn: row.name_en,
    description: row.description,
    category: row.category,
    sourceCategory: row.source_category,
    rating: publicRating({
      value: Number(row.rating),
      sourceUrl: row.rating_source_url,
      scale: row.rating_scale == null ? null : Number(row.rating_scale),
      count: row.rating_count,
    }),
    price: row.entry_fee != null && (row.entry_fee_source_url || row.entry_fee_source_reference) && row.entry_fee_verified_at
      ? `${Number(row.entry_fee)} BYN`
      : null,
    duration: row.duration_source ? row.duration : null,
    image: "",
    coordinates: [Number(row.lat), Number(row.lng)],
    city: row.city,
    region: row.region,
    entryFee: row.entry_fee != null && (row.entry_fee_source_url || row.entry_fee_source_reference) && row.entry_fee_verified_at
      ? Number(row.entry_fee)
      : null,
    workingHours: row.working_hours_source_url && row.working_hours_verified_at ? row.working_hours : null,
    bestSeason: row.best_season,
    themeTags: row.theme_tags ?? [],
    aliases: row.aliases ?? [],
    unescoStatus: row.unesco_status,
    protectedAreaTags: row.protected_area_tags ?? [],
    score: Number(row.score ?? 0),
  };
}

function sanitizeLike(queryText: string): string {
  return `%${queryText.trim().replace(/[%_\\]/g, "")}%`;
}

const STOP_WORDS = new Set([
  "trip",
  "goal",
  "custom",
  "user",
  "departure",
  "city",
  "dates",
  "date",
  "budget",
  "limit",
  "route",
  "places",
  "place",
  "подбери",
  "стартовые",
  "точки",
  "маршрута",
  "для",
  "онбординга",
  "цель",
  "поездки",
  "город",
  "отправления",
  "даты",
  "бюджет",
]);

const GOAL_SOURCE_CATEGORIES: Record<string, string[]> = {
  castles: ["castle", "palace", "fortress"],
  culture: ["museum", "church", "estate", "industrial", "castle", "palace", "fortress"],
  nature: ["nature", "park", "reserve", "lake", "forest"],
  gastro: ["restaurant", "cafe", "market", "food", "farm"],
  active: ["nature", "park", "reserve", "lake", "trail", "entertainment"],
  family: ["museum", "nature", "park", "castle", "palace", "entertainment"],
};

const GOAL_TOP_CATEGORIES: Record<string, string[]> = {
  castles: ["culture"],
  culture: ["culture"],
  nature: ["nature"],
  gastro: ["food"],
  active: ["nature", "entertainment"],
  family: ["culture", "nature", "entertainment"],
};

const THEME_QUERY_PATTERNS: Array<{ pattern: RegExp; tags: string[] }> = [
  { pattern: /\bunesco\b|юнеско/i, tags: ["unesco-world-heritage", "unesco-tentative", "unesco-intangible"] },
  { pattern: /эко(?:туризм)?|ecotour|природ|заповед|заказник/i, tags: ["eco-tourism", "nature-reserve", "zakaznik", "national-park"] },
  { pattern: /национальн(?:ый|ого) парк|national park/i, tags: ["national-park"] },
  { pattern: /религи|паломнич|храм|церк|кост[её]л|монастыр|religious/i, tags: ["religious-tourism"] },
  { pattern: /этно|народн(?:ая|ой) архитектур|традиц|ethno/i, tags: ["ethno-tourism"] },
  { pattern: /военн|мемориал|крепост|military/i, tags: ["military-history"] },
  { pattern: /гастр|еда|кухн|дегуста|gastr/i, tags: ["gastronomic-tourism"] },
  { pattern: /актив|вело|сплав|трек|active/i, tags: ["active-tourism"] },
  { pattern: /агро(?:туризм)?|агроусад|сельск(?:ий|ого) туризм|agritour/i, tags: ["agritourism"] },
  { pattern: /событийн|фестивал|праздник|мероприят|event tourism/i, tags: ["event-tourism"] },
  { pattern: /образоват|учебн|познавательн|educational tourism/i, tags: ["educational-tourism"] },
  { pattern: /делов(?:ой|ого) туризм|business tourism/i, tags: ["business-tourism"] },
  { pattern: /промышленн|производственн(?:ая|ые) экскурс|завод|фабрик|industrial tourism/i, tags: ["industrial-tourism"] },
  { pattern: /охотнич|охота|hunting/i, tags: ["hunting-tourism"] },
  { pattern: /ramsar|рамсар/i, tags: ["ramsar"] },
];

function requestedThemeTags(queryText: string): string[] {
  return [...new Set(THEME_QUERY_PATTERNS.filter(({ pattern }) => pattern.test(queryText)).flatMap(({ tags }) => tags))];
}

function extractLineValue(queryText: string, label: string): string {
  const escaped = label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const match = queryText.match(new RegExp(`${escaped}\\s*:\\s*([^\\n]+)`, "i"));
  return match?.[1]?.trim() ?? "";
}

function extractTripGoal(queryText: string): string {
  return extractLineValue(queryText, "trip goal").toLowerCase();
}

function extractDepartureCity(queryText: string): string {
  return extractLineValue(queryText, "departure city").toLowerCase();
}

function normalizeText(value: string | null | undefined): string {
  return (value ?? "").toLowerCase();
}

function queryTokens(queryText: string): string[] {
  const tokens = queryText
    .toLowerCase()
    .replace(/https?:\/\/\S+/g, " ")
    .match(/[\p{L}\p{N}-]{3,}/gu) ?? [];

  return [...new Set(tokens)]
    .filter((token) => !STOP_WORDS.has(token))
    .filter((token) => !/^\d{4}(-\d{2})?(-\d{2})?$/.test(token))
    .slice(0, 32);
}

function extractDepartureCoords(queryText: string): { lat: number | null; lng: number | null } {
  const latRaw = extractLineValue(queryText, "departure lat");
  const lngRaw = extractLineValue(queryText, "departure lng");
  const lat = latRaw ? Number(latRaw) : NaN;
  const lng = lngRaw ? Number(lngRaw) : NaN;
  return {
    lat: Number.isFinite(lat) ? lat : null,
    lng: Number.isFinite(lng) ? lng : null,
  };
}

function scoreRow(
  row: RoutePlaceRow,
  queryText: string,
  includeIds: Set<string>,
  departureCoords?: { lat: number; lng: number } | null
): number {
  const goal = extractTripGoal(queryText);
  const departureCity = extractDepartureCity(queryText);
  const tokens = queryTokens(queryText);
  const sourceCategory = normalizeText(row.source_category);
  const category = normalizeText(row.category);
  const searchable = normalizeText(
    [
      row.id,
      row.name,
      row.name_ru,
      row.name_en,
      row.name_be,
      row.name_zh,
      row.description,
      row.city,
      row.region,
      row.source_category,
      row.category,
      ...(row.aliases ?? []),
      ...(row.theme_tags ?? []),
      row.unesco_status,
      ...(row.protected_area_tags ?? []),
    ]
      .filter(Boolean)
      .join(" ")
  );

  let score = includeIds.has(row.id) ? 4 : 0;

  const goalSources = GOAL_SOURCE_CATEGORIES[goal] ?? [];
  const goalCategories = GOAL_TOP_CATEGORIES[goal] ?? [];
  if (goalSources.includes(sourceCategory)) score += 3;
  if (goalCategories.includes(category)) score += 1.4;
  const requestedThemes = requestedThemeTags(queryText);
  if (requestedThemes.length) {
    const rowThemes = new Set(row.theme_tags ?? []);
    score += requestedThemes.filter((tag) => rowThemes.has(tag)).length * 2.4;
  }

  if (goal && searchable.includes(goal)) score += 1;

  if (departureCity) {
    if (normalizeText(row.city).includes(departureCity)) score += 1.2;
    if (normalizeText(row.region).includes(departureCity)) score += 0.6;
    if (normalizeText(row.id).includes(departureCity.replace(/\s+/g, "-"))) score += 0.4;
  }

  if (departureCoords) {
    const km = haversineKm(
      departureCoords.lat,
      departureCoords.lng,
      Number(row.lat),
      Number(row.lng)
    );
    score += proximityScore(km);
  }

  for (const token of tokens) {
    if (token === goal || token === departureCity) continue;
    if (
      normalizeText(row.name).includes(token) ||
      normalizeText(row.name_ru).includes(token) ||
      normalizeText(row.name_en).includes(token) ||
      normalizeText(row.name_be).includes(token) ||
      normalizeText(row.name_zh).includes(token)
    ) {
      score += 1.1;
    } else if ((row.aliases ?? []).some((alias) => normalizeText(alias).includes(token))) {
      score += 1;
    } else if ((row.theme_tags ?? []).some((tag) => normalizeText(tag).includes(token)) || sourceCategory.includes(token) || category.includes(token)) {
      score += 0.9;
    } else if (normalizeText(row.city).includes(token) || normalizeText(row.region).includes(token)) {
      score += 0.55;
    } else if (normalizeText(row.description).includes(token)) {
      score += 0.28;
    }
  }

  score += Math.min(Math.max(Number(row.rating) || 0, 0), 5) / 50;
  return score;
}

export async function retrieveRoutePlacesOnly(
  queryText: string,
  options: {
    limit?: number;
    includeIds?: string[];
    departureLat?: number;
    departureLng?: number;
  } = {}
): Promise<RoutePlace[]> {
  const limit = Math.min(Math.max(options.limit ?? 24, 1), 80);
  const trimmed = queryText.trim();
  const includeIds = [...new Set(options.includeIds ?? [])].slice(0, 40);
  const includeIdSet = new Set(includeIds);
  const rowsById = new Map<string, RoutePlaceRow>();

  const parsedCoords = extractDepartureCoords(trimmed);
  const departureCoords =
    options.departureLat != null &&
    options.departureLng != null &&
    Number.isFinite(options.departureLat) &&
    Number.isFinite(options.departureLng)
      ? { lat: options.departureLat, lng: options.departureLng }
      : parsedCoords.lat != null && parsedCoords.lng != null
        ? { lat: parsedCoords.lat, lng: parsedCoords.lng }
        : null;

  if (includeIds.length) {
    const rows = await query<RoutePlaceRow>(
      `SELECT id, name, name_ru, name_en, name_be, name_zh, description, category, source_category,
              rating::text, price, duration, image, lat::text, lng::text,
              city, region, entry_fee::text, working_hours, best_season,
              theme_tags,aliases,unesco_status,protected_area_tags,
              rating_source_url, rating_scale::text, rating_count, duration_source,
              entry_fee_source_url, entry_fee_source_reference, entry_fee_verified_at, working_hours_source_url, working_hours_verified_at,
              2.0 AS score
       FROM location_catalog lc
       WHERE is_active = true AND content_status = 'published' AND alesya_enabled = true AND ${PUBLIC_TOURIST_CANONICAL_SQL} AND id = ANY($1::text[])`,
      [includeIds]
    );
    rows.forEach((row) => rowsById.set(row.id, row));
  }

  if (trimmed) {
    const tokens = queryTokens(trimmed).slice(0, 10);
    const tokenPatterns = tokens.map((token) => `%${token.replace(/[%_\\]/g, "")}%`);
    const candidateLimit = Math.min(Math.max(limit * 6, 80), 240);

    const rows = await query<RoutePlaceRow>(
      `SELECT id, name, name_ru, name_en, name_be, name_zh, description, category, source_category,
              rating::text, price, duration, image, lat::text, lng::text,
              city, region, entry_fee::text, working_hours, best_season,
              theme_tags,aliases,unesco_status,protected_area_tags,
              rating_source_url, rating_scale::text, rating_count, duration_source,
              entry_fee_source_url, entry_fee_source_reference, entry_fee_verified_at, working_hours_source_url, working_hours_verified_at,
              GREATEST(
                similarity(COALESCE(name, ''), $1),
                similarity(COALESCE(name_ru, ''), $1),
                similarity(COALESCE(name_en, ''), $1),
                similarity(COALESCE(name_be, ''), $1),
                similarity(COALESCE(name_zh, ''), $1),
                word_similarity($1, COALESCE(name, '')),
                word_similarity($1, COALESCE(name_ru, '')),
                strict_word_similarity($1, COALESCE(name, '')),
                similarity(COALESCE(city, ''), $1) * 0.75,
                similarity(COALESCE(region, ''), $1) * 0.55
              ) AS score
       FROM location_catalog lc
       WHERE is_active = true AND content_status = 'published' AND alesya_enabled = true
         AND ${PUBLIC_TOURIST_CANONICAL_SQL}
         AND (
           name % $1 OR name_ru % $1 OR name_en % $1 OR name_be % $1 OR name_zh % $1
           OR $1 <% COALESCE(name, '') OR $1 <% COALESCE(name_ru, '')
           OR $1 <<% COALESCE(name, '') OR $1 <<% COALESCE(name_ru, '')
           OR city % $1 OR region % $1
           OR (cardinality($2::text[]) > 0 AND (
             name ILIKE ANY($2::text[]) OR name_ru ILIKE ANY($2::text[]) OR name_en ILIKE ANY($2::text[])
             OR name_be ILIKE ANY($2::text[]) OR name_zh ILIKE ANY($2::text[])
             OR description ILIKE ANY($2::text[]) OR city ILIKE ANY($2::text[]) OR region ILIKE ANY($2::text[])
             OR source_category ILIKE ANY($2::text[]) OR category ILIKE ANY($2::text[])
             OR EXISTS (SELECT 1 FROM unnest(COALESCE(aliases, ARRAY[]::text[])) AS alias WHERE alias ILIKE ANY($2::text[]))
             OR EXISTS (SELECT 1 FROM unnest(COALESCE(theme_tags, ARRAY[]::text[])) AS tag WHERE tag ILIKE ANY($2::text[]))
           ))
         )
       ORDER BY score DESC, rating DESC, name ASC
       LIMIT $3`,
      [trimmed, tokenPatterns, candidateLimit]
    );

    rows
      .map((row) => ({ row, score: scoreRow(row, trimmed, includeIdSet, departureCoords) + Number(row.score ?? 0) * 1.8 }))
      .filter(({ score }) => score > 0)
      .sort((a, b) => b.score - a.score || Number(b.row.rating) - Number(a.row.rating) || a.row.name.localeCompare(b.row.name))
      .slice(0, limit)
      .forEach(({ row, score }) => rowsById.set(row.id, { ...row, score }));
  }

  if (rowsById.size === 0) {
    const rows = await query<RoutePlaceRow>(
      `SELECT id, name, name_ru, name_en, name_be, name_zh, description, category, source_category,
              rating::text, price, duration, image, lat::text, lng::text,
              city, region, entry_fee::text, working_hours, best_season,
              theme_tags,aliases,unesco_status,protected_area_tags,
              rating_source_url, rating_scale::text, rating_count, duration_source,
              entry_fee_source_url, entry_fee_source_reference, entry_fee_verified_at, working_hours_source_url, working_hours_verified_at,
              0.1 AS score
       FROM location_catalog lc
       WHERE is_active = true AND content_status = 'published' AND alesya_enabled = true AND ${PUBLIC_TOURIST_CANONICAL_SQL}
       ORDER BY rating DESC, name ASC
       LIMIT $1`,
      [limit]
    );
    rows.forEach((row) => rowsById.set(row.id, row));
  }

  return [...rowsById.values()]
    .map(mapRow)
    .sort((a, b) => b.score - a.score || (b.rating ?? 0) - (a.rating ?? 0) || a.name.localeCompare(b.name))
    .slice(0, limit);
}
