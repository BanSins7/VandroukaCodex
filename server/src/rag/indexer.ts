import { query } from "../db.js";
import { TOP_BELARUS_ATTRACTIONS } from "../seeds/attractions.js";
import { PUBLIC_TOURIST_CANONICAL_SQL } from "../catalog/publicPolicy.js";
import {
  buildAttractionRagMetadata,
} from "../seeds/attractionCatalogNormalization.js";
import { contentHash, embedText, embedTexts, isEmbeddingConfigured, vectorLiteral } from "./embeddings.js";
import { allGuideChunks } from "./knowledgeArticles.js";
import type { IndexableChunk } from "./types.js";

export type LocationRow = {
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
  theme_tags: string[] | null;
  aliases: string[] | null;
  unesco_status: string | null;
  protected_area_tags: string[] | null;
  working_hours: string | null;
  best_season: string | null;
  entry_fee: string | null;
  name_en: string | null;
  last_verified_at: Date | string | null;
  rating_source_url: string | null;
  rating_scale: string | null;
  rating_count: number | null;
  duration_source: string | null;
  entry_fee_source_url: string | null;
  entry_fee_source_reference: string | null;
  entry_fee_verified_at: Date | string | null;
  working_hours_source_url: string | null;
  working_hours_verified_at: Date | string | null;
};

const attractionsById = new Map(TOP_BELARUS_ATTRACTIONS.map((attraction) => [attraction.id, attraction]));

export function locationToChunk(loc: LocationRow): IndexableChunk {
  const attraction = attractionsById.get(loc.id);
  const hasRating = Boolean(loc.rating_source_url && loc.rating_scale && loc.rating_count && loc.rating_count > 0);
  const hasPrice = Boolean(loc.entry_fee != null && (loc.entry_fee_source_url || loc.entry_fee_source_reference) && loc.entry_fee_verified_at);
  const hasHours = Boolean(loc.working_hours && loc.working_hours_source_url && loc.working_hours_verified_at);
  const aliases = [...new Set([...(loc.aliases ?? []), ...(attraction?.aliases ?? [])])];
  const themes = loc.theme_tags ?? [];
  const content = [
    `Место: ${loc.name}`,
    loc.name_en ? `Название на английском: ${loc.name_en}` : "",
    aliases.length ? `Другие названия: ${aliases.join("; ")}` : "",
    loc.city ? `Город: ${loc.city}` : "",
    loc.region ? `Область: ${loc.region}` : "",
    loc.address ? `Адрес: ${loc.address}` : "",
    `Категория: ${loc.source_category ?? loc.category}`,
    themes.length ? `Темы: ${themes.join(", ")}` : "",
    loc.unesco_status ? `Статус UNESCO: ${loc.unesco_status}` : "",
    loc.protected_area_tags?.length ? `Охраняемая территория: ${loc.protected_area_tags.join(", ")}` : "",
    `Описание: ${loc.description}`,
    hasRating ? `Проверенный рейтинг: ${loc.rating}/${loc.rating_scale} (${loc.rating_count} оценок)` : "",
    hasPrice ? `Подтверждённая стоимость входа: ${loc.entry_fee} BYN` : "",
    loc.price_details ? `Детали стоимости: ${loc.price_details}` : "",
    loc.duration_source && loc.duration ? `Рекомендуемое время посещения: ${loc.duration}` : "",
    hasHours ? `Подтверждённый режим работы: ${loc.working_hours}` : "",
    loc.best_season ? `Сезон: ${loc.best_season}` : "",
    `Координаты: ${loc.lat}, ${loc.lng}`,
    loc.last_verified_at ? `Последняя редакционная проверка: ${new Date(loc.last_verified_at).toISOString()}` : "",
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
      catalogId: loc.id,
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
      tags: [...new Set([...(attraction?.tags ?? []), ...themes])],
      themeTags: themes,
      aliases,
      unescoStatus: loc.unesco_status,
      protectedAreaTags: loc.protected_area_tags ?? [],
    },
  };
}

type ChunkState = {
  id: string;
  content_hash: string;
  has_embedding: boolean;
};

async function writeChunk(chunk: IndexableChunk, vector: number[] | null): Promise<void> {
  const hash = contentHash(`${chunk.title}\n${chunk.content}`);
  const embeddingJson = vector ? JSON.stringify(vector) : null;
  const embeddingVector = vector ? vectorLiteral(vector) : null;

  await query(
    `INSERT INTO knowledge_chunks (
       id, source, source_id, title, content, content_hash,
       embedding_json, embedding, metadata_json, updated_at
     ) VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8::vector, $9::jsonb, now())
     ON CONFLICT (id) DO UPDATE SET
       source = EXCLUDED.source,
       source_id = EXCLUDED.source_id,
       title = EXCLUDED.title,
       content = EXCLUDED.content,
       content_hash = EXCLUDED.content_hash,
       embedding_json = EXCLUDED.embedding_json,
       embedding = EXCLUDED.embedding,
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
      embeddingVector,
      JSON.stringify(chunk.metadata ?? {}),
    ]
  );
}

async function upsertChunk(chunk: IndexableChunk): Promise<boolean> {
  const hash = contentHash(`${chunk.title}\n${chunk.content}`);
  const shouldEmbed = isEmbeddingConfigured();
  const existing = await query<ChunkState>(
    `SELECT id, content_hash, (embedding IS NOT NULL) AS has_embedding
     FROM knowledge_chunks WHERE id = $1`,
    [chunk.id]
  );

  if (existing[0]?.content_hash === hash && (!shouldEmbed || existing[0]?.has_embedding)) {
    return false;
  }

  const vector = shouldEmbed ? await embedText(`${chunk.title}\n\n${chunk.content}`) : null;
  await writeChunk(chunk, vector);
  return true;
}

async function collectLocationChunks(): Promise<IndexableChunk[]> {
  const rows = await query<LocationRow>(
    `SELECT id, name, description, category, rating::text, price, duration, image, lat, lng,
            city, region, source_category, address, price_details, theme_tags, aliases, unesco_status, protected_area_tags,
            working_hours, best_season, entry_fee::text, name_en,
            last_verified_at, rating_source_url, rating_scale::text,
            rating_count, duration_source, entry_fee_source_url, entry_fee_source_reference, entry_fee_verified_at,
            working_hours_source_url, working_hours_verified_at
     FROM location_catalog lc
     WHERE is_active = true AND content_status = 'published' AND alesya_enabled = true AND ${PUBLIC_TOURIST_CANONICAL_SQL}`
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

async function indexChunks(chunks: IndexableChunk[]): Promise<{ indexed: number; skipped: number; embedded: number }> {
  if (!chunks.length) return { indexed: 0, skipped: 0, embedded: 0 };

  const ids = chunks.map((chunk) => chunk.id);
  const existingRows = await query<ChunkState>(
    `SELECT id, content_hash, (embedding IS NOT NULL) AS has_embedding
     FROM knowledge_chunks
     WHERE id = ANY($1::text[])`,
    [ids]
  );
  const existing = new Map(existingRows.map((row) => [row.id, row]));
  const embeddingConfigured = isEmbeddingConfigured();
  const pending = chunks.filter((chunk) => {
    const state = existing.get(chunk.id);
    const hash = contentHash(`${chunk.title}\n${chunk.content}`);
    return !state || state.content_hash !== hash || (embeddingConfigured && !state.has_embedding);
  });

  const vectors = embeddingConfigured
    ? await embedTexts(pending.map((chunk) => `${chunk.title}\n\n${chunk.content}`))
    : pending.map(() => null);

  let embedded = 0;
  for (let index = 0; index < pending.length; index += 1) {
    const vector = vectors[index] ?? null;
    if (vector) embedded += 1;
    await writeChunk(pending[index]!, vector);
    if ((index + 1) % 100 === 0 || index + 1 === pending.length) {
      console.log(`[rag] indexed ${index + 1}/${pending.length} changed chunks`);
    }
  }

  return {
    indexed: pending.length,
    skipped: chunks.length - pending.length,
    embedded,
  };
}

export async function indexKnowledgeBase(): Promise<{ indexed: number; skipped: number; removed: number }> {
  const locationChunks = await collectLocationChunks();
  const activeSourceIds = locationChunks.map((chunk) => chunk.sourceId).filter(Boolean) as string[];
  const removed = await purgeStaleLocationChunks(activeSourceIds);
  const chunks = [...locationChunks, ...allGuideChunks()];
  const result = await indexChunks(chunks);

  await query(
    `UPDATE location_catalog
     SET rag_status = 'indexed', rag_indexed_at = now()
     WHERE is_active = true AND content_status = 'published' AND alesya_enabled = true`
  );

  console.log(
    `[rag] knowledge index: ${result.indexed} updated, ${result.skipped} unchanged, ${removed} removed ` +
    `(${chunks.length} total chunks, embeddings=${isEmbeddingConfigured()}, embedded=${result.embedded}, locationEmbeddings=true, store=pgvector)`
  );

  return { indexed: result.indexed, skipped: result.skipped, removed };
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
