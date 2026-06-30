import { query } from "../db.js";
import { TOP_BELARUS_ATTRACTIONS } from "../seeds/attractions.js";
import {
  buildAttractionRagMetadata,
  buildAttractionRagText,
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
  working_hours: string | null;
  best_season: string | null;
  entry_fee: string | null;
  name_en: string | null;
};

const attractionsById = new Map(TOP_BELARUS_ATTRACTIONS.map((attraction) => [attraction.id, attraction]));

function locationToChunk(loc: LocationRow): IndexableChunk {
  const attraction = attractionsById.get(loc.id);
  const content = attraction
    ? buildAttractionRagText(attraction)
    : [
        `Место: ${loc.name}`,
        loc.city ? `Город: ${loc.city}` : "",
        loc.region ? `Область: ${loc.region}` : "",
        `Категория: ${loc.source_category ?? loc.category}`,
        `Описание: ${loc.description}`,
        `Рейтинг: ${loc.rating}/5`,
        `Стоимость: ${loc.price || "не указана"}`,
        loc.entry_fee != null ? `Вход: ${loc.entry_fee} BYN` : "",
        `Время посещения: ${loc.duration || "не указано"}`,
        loc.working_hours ? `Часы работы: ${loc.working_hours}` : "",
        loc.best_season ? `Сезон: ${loc.best_season}` : "",
        `Координаты: ${loc.lat}, ${loc.lng}`,
        "Страна: Беларусь. Источник: каталог Vandrouka.",
      ]
        .filter(Boolean)
        .join("\n");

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
      image: loc.image,
      nameEn: loc.name_en,
      entryFee: loc.entry_fee,
      workingHours: loc.working_hours,
      bestSeason: loc.best_season,
      tags: attraction?.tags ?? [],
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
            city, region, source_category, working_hours, best_season, entry_fee::text, name_en
     FROM location_catalog
     WHERE is_active = true`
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
