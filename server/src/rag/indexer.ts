import { query } from "../db.js";
import { TOP_BELARUS_ATTRACTIONS } from "../seeds/attractions.js";
import {
  buildAttractionRagMetadata,
} from "../seeds/attractionCatalogNormalization.js";
import { contentHash, embedText, isEmbeddingConfigured } from "./embeddings.js";
import { allGuideChunks } from "./knowledgeArticles.js";
import type { IndexableChunk } from "./types.js";

type LocationRow = {
  id: string;
  name: string;
  description: string;
  category: string;
  rating: string;
  price: string;
  duration: string;
  image: string;
  lat: number;
  lng: number;
  city: string | null;
  region: string | null;
  source_category: string | null;
  address: string | null;
  price_details: string | null;
  contact_website: string | null;
  contact_email: string | null;
  contact_phone: string | null;
  source_tags: string[] | null;
  working_hours: string | null;
  best_season: string | null;
  entry_fee: string | null;
  name_en: string | null;
  source_url: string | null;
  last_verified_at: Date | string | null;
  rating_source_url: string | null;
  rating_scale: string | null;
  rating_count: number | null;
  duration_source: string | null;
  entry_fee_source_url: string | null;
  entry_fee_verified_at: Date | string | null;
  working_hours_source_url: string | null;
  working_hours_verified_at: Date | string | null;
};

const attractionsById = new Map(TOP_BELARUS_ATTRACTIONS.map((attraction) => [attraction.id, attraction]));

function locationToChunk(loc: LocationRow): IndexableChunk {
  const attraction = attractionsById.get(loc.id);
  const hasRating = Boolean(loc.rating_source_url && loc.rating_scale && loc.rating_count && loc.rating_count > 0);
  const hasPrice = Boolean(loc.entry_fee != null && loc.entry_fee_source_url && loc.entry_fee_verified_at);
  const hasHours = Boolean(loc.working_hours && loc.working_hours_source_url && loc.working_hours_verified_at);
  const content = [
    `Место: ${loc.name}`,
    loc.name_en ? `Название на английском: ${loc.name_en}` : "",
    attraction?.aliases?.length ? `Другие названия: ${attraction.aliases.join("; ")}` : "",
    loc.city ? `Город: ${loc.city}` : "",
    loc.region ? `Область: ${loc.region}` : "",
    loc.address ? `Адрес: ${loc.address}` : "",
    `Категория: ${loc.source_category ?? loc.category}`,
    `Описание: ${loc.description}`,
    hasRating ? `Рейтинг: ${loc.rating}/${loc.rating_scale} (${loc.rating_count} оценок), источник: ${loc.rating_source_url}` : "",
    hasPrice ? `Подтверждённая стоимость входа: ${loc.entry_fee} BYN, источник: ${loc.entry_fee_source_url}` : "",
    loc.price_details ? `Детали стоимости: ${loc.price_details}` : "",
    loc.duration_source && loc.duration ? `Рекомендуемое время посещения: ${loc.duration} (${loc.duration_source})` : "",
    hasHours ? `Подтверждённый режим работы: ${loc.working_hours}, источник: ${loc.working_hours_source_url}` : "",
    loc.best_season ? `Сезон: ${loc.best_season}` : "",
    loc.contact_website ? `Сайт: ${loc.contact_website}` : "",
    loc.contact_phone ? `Телефон: ${loc.contact_phone}` : "",
    loc.contact_email ? `Email: ${loc.contact_email}` : "",
    `Координаты: ${loc.lat}, ${loc.lng}`,
    `Публичный источник записи: ${loc.source_url ?? "редакционная проверка"}`,
    loc.last_verified_at ? `Последняя проверка: ${new Date(loc.last_verified_at).toISOString()}` : "",
    "Страна: Беларусь.",
  ].filter(Boolean).join("\n");

  return {
    id: `loc:${loc.id}`,
    source: "location_catalog",
    sourceId: loc.id,
    title: loc.name,
    content,
    metadata: {
      ...(attraction ? buildAttractionRagMetadata(attraction) : {}),
      category: attraction?.category ?? loc.source_category ?? loc.category,
      appCategory: loc.category,
      sourceCategory: loc.source_category,
      sourceCategoryRaw: attraction?.category ?? loc.source_category,
      lat: loc.lat,
      lng: loc.lng,
      city: loc.city,
      region: loc.region,
      nameEn: loc.name_en,
      entryFee: hasPrice ? loc.entry_fee : null,
      workingHours: hasHours ? loc.working_hours : null,
      bestSeason: loc.best_season,
      tags: attraction?.tags ?? loc.source_tags ?? [],
      aliases: attraction?.aliases ?? [],
    },
  };
}

async function upsertChunk(chunk: IndexableChunk): Promise<boolean> {
  const hash = contentHash(`${chunk.title}\n${chunk.content}`);
  const existing = await query<{ content_hash: string }>(
    "SELECT content_hash FROM knowledge_chunks WHERE id = $1",
    [chunk.id]
  );

  if (existing[0]?.content_hash === hash) {
    return false;
  }

  let embeddingJson: string | null = null;
  if (isEmbeddingConfigured()) {
    const vector = await embedText(`${chunk.title}\n\n${chunk.content}`);
    if (vector) {
      embeddingJson = JSON.stringify(vector);
    }
  }

  await query(
    `INSERT INTO knowledge_chunks (
       id, source, source_id, title, content, content_hash, embedding_json, metadata_json, updated_at
     ) VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8::jsonb, now())
     ON CONFLICT (id) DO UPDATE SET
       source = EXCLUDED.source,
       source_id = EXCLUDED.source_id,
       title = EXCLUDED.title,
       content = EXCLUDED.content,
       content_hash = EXCLUDED.content_hash,
       embedding_json = EXCLUDED.embedding_json,
       metadata_json = EXCLUDED.metadata_json,
       updated_at = now()`,
    [
      chunk.id,
      chunk.source,
      chunk.sourceId ?? null,
      chunk.title,
      chunk.content,
      hash,
      embeddingJson,
      JSON.stringify(chunk.metadata ?? {}),
    ]
  );

  return true;
}

async function collectLocationChunks(): Promise<IndexableChunk[]> {
  const rows = await query<LocationRow>(
    `SELECT id, name, description, category, rating::text, price, duration, image, lat, lng,
            city, region, source_category, address, price_details, contact_website, contact_email, contact_phone, source_tags,
            working_hours, best_season, entry_fee::text, name_en,
            source_url, last_verified_at, rating_source_url, rating_scale::text,
            rating_count, duration_source, entry_fee_source_url, entry_fee_verified_at,
            working_hours_source_url, working_hours_verified_at
     FROM location_catalog
     WHERE is_active = true AND content_status = 'published'`
  );
  return rows.map(locationToChunk);
}

async function purgeStaleLocationChunks(activeSourceIds: string[]): Promise<number> {
  if (activeSourceIds.length === 0) {
    const removed = await query<{ id: string }>(
      `DELETE FROM knowledge_chunks WHERE source = 'location_catalog' RETURNING id`
    );
    return removed.length;
  }

  const removed = await query<{ id: string }>(
    `DELETE FROM knowledge_chunks
     WHERE source = 'location_catalog'
       AND (source_id IS NULL OR NOT (source_id = ANY($1::text[])))
     RETURNING id`,
    [activeSourceIds]
  );
  return removed.length;
}

export async function indexKnowledgeBase(): Promise<{ indexed: number; skipped: number; removed: number }> {
  const locationChunks = await collectLocationChunks();
  const activeSourceIds = locationChunks.map((chunk) => chunk.sourceId).filter(Boolean) as string[];
  const removed = await purgeStaleLocationChunks(activeSourceIds);
  const chunks = [...locationChunks, ...allGuideChunks()];
  let indexed = 0;
  let skipped = 0;

  for (const chunk of chunks) {
    const changed = await upsertChunk(chunk);
    if (changed) indexed += 1;
    else skipped += 1;
  }

  await query(
    `UPDATE location_catalog
     SET rag_status = 'indexed', rag_indexed_at = now()
     WHERE is_active = true AND content_status = 'published'`
  );

  console.log(
    `[rag] knowledge index: ${indexed} updated, ${skipped} unchanged, ${removed} removed (${chunks.length} total chunks, embeddings=${isEmbeddingConfigured()})`
  );

  return { indexed, skipped, removed };
}

export async function cacheWebChunk(
  queryText: string,
  title: string,
  content: string,
  url?: string
): Promise<void> {
  const id = `web:${contentHash(queryText + title).slice(0, 24)}`;
  await upsertChunk({
    id,
    source: "web_cache",
    sourceId: url,
    title,
    content,
    metadata: { query: queryText, url },
  });
}
