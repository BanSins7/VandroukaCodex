import { query } from "../db.js";
import { embedText, vectorLiteral } from "./embeddings.js";
import type { RagHit } from "./types.js";

type ChunkRow = {
  id: string;
  source: string;
  source_id?: string | null;
  title: string;
  content: string;
  metadata_json: Record<string, unknown>;
  rank?: number;
};

const TOP_K = Number(process.env.RAG_TOP_K ?? 6);

type MetadataFilterKey =
  | "city"
  | "region"
  | "category"
  | "subcategory"
  | "ragCategory"
  | "reviewStatus";

type MetadataFilters = Partial<Record<MetadataFilterKey, string[]>>;

type SearchOptions = {
  filters?: MetadataFilters;
  inferFilters?: boolean;
};

const STOP_WORDS = new Set([
  "как",
  "что",
  "где",
  "когда",
  "сколько",
  "можно",
  "нужно",
  "есть",
  "или",
  "для",
  "про",
  "это",
  "the",
  "and",
]);

function buildOrTsQuery(queryText: string): string | null {
  const words = queryText
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s-]/gu, " ")
    .split(/\s+/)
    .map((w) => w.trim())
    .filter((w) => w.length >= 3 && !STOP_WORDS.has(w))
    .slice(0, 6);

  if (!words.length) return null;
  return words.map((w) => `${w}:*`).join(" | ");
}

function unique(values: Array<string | undefined | null>): string[] {
  return [...new Set(values.filter((value): value is string => Boolean(value)))];
}

function hasFilters(filters: MetadataFilters): boolean {
  return Object.values(filters).some((values) => Boolean(values?.length));
}

function inferMetadataFilters(queryText: string): MetadataFilters {
  const q = queryText.toLowerCase();
  const filters: MetadataFilters = {};

  const cityMatches: string[] = [];
  if (q.includes("брест")) cityMatches.push("Брест");
  if (q.includes("минск")) cityMatches.push("Минск");
  if (q.includes("ивье") || q.includes("ивья")) cityMatches.push("Ивье");
  if (/(^|\s)мир([аеуыом]|\s|$)/.test(q)) cityMatches.push("Мир");
  if (q.includes("несвиж")) cityMatches.push("Несвиж");
  if (cityMatches.length) filters.city = unique(cityMatches);

  const regionMatches: string[] = [];
  if (/брестск/.test(q)) regionMatches.push("Брестская область");
  if (/минск(ая|ой|ую|ую область)|минской област/.test(q)) regionMatches.push("Минская область");
  if (/гродненск/.test(q)) regionMatches.push("Гродненская область");
  if (/витебск/.test(q)) regionMatches.push("Витебская область");
  if (/могил[её]вск/.test(q)) regionMatches.push("Могилёвская область");
  if (/гомельск/.test(q)) regionMatches.push("Гомельская область");
  if (regionMatches.length) filters.region = unique(regionMatches);

  if (/форт|крепост|фортификац|военн/.test(q)) {
    filters.ragCategory = ["military"];
  }
  if (/татар|мечет|ислам|мусульман/.test(q)) {
    filters.ragCategory = ["religious"];
    filters.subcategory = ["mosque"];
  }
  if (/железнодорож|паровоз|поезд/.test(q)) {
    filters.subcategory = ["railway-museum"];
  }
  if (/усадьб|дом-музей|колас|купал|орда/.test(q)) {
    filters.subcategory = ["manor-museum", "house-museum"];
  }
  if (/реб[её]н|дет|семь|семей|дожд|аквапарк|зоопарк|цирк/.test(q)) {
    filters.ragCategory = unique([...(filters.ragCategory ?? []), "entertainment"]);
  }
  if (/замок/.test(q)) filters.category = ["castle"];
  if (/дворец/.test(q)) filters.category = ["palace"];

  return filters;
}

function buildMetadataPredicate(filters: MetadataFilters, firstParamIndex: number) {
  const clauses: string[] = [];
  const params: string[][] = [];
  let index = firstParamIndex;

  for (const key of ["city", "region", "category", "subcategory", "ragCategory", "reviewStatus"] as const) {
    const values = filters[key];
    if (!values?.length) continue;
    clauses.push(`metadata_json ->> '${key}' = ANY($${index}::text[])`);
    params.push(values);
    index += 1;
  }

  return {
    sql: clauses.length ? ` AND ${clauses.join(" AND ")}` : "",
    params,
  };
}

export function inferRagMetadataFilters(queryText: string): MetadataFilters {
  return inferMetadataFilters(queryText);
}

function metadataForRow(row: ChunkRow): Record<string, unknown> {
  if (row.source !== "location_catalog" || !row.source_id) return row.metadata_json;
  return { ...row.metadata_json, catalogId: row.source_id };
}

function hitKey(hit: RagHit): string {
  if (hit.source === "location_catalog") {
    const catalogId = typeof hit.metadata?.catalogId === "string" ? hit.metadata.catalogId : null;
    if (catalogId) return `catalog:${catalogId}`;
    if (hit.id.startsWith("loc:")) return `catalog:${hit.id.slice(4)}`;
  }
  const url = typeof hit.metadata?.url === "string" ? hit.metadata.url : null;
  return url ? `${hit.source}:${url}` : `${hit.source}:${hit.id}`;
}

function rowToHit(row: ChunkRow, score: number): RagHit {
  return {
    id: row.id,
    source: row.source as RagHit["source"],
    title: row.title,
    content: row.content,
    score,
    metadata: metadataForRow(row),
  };
}

async function searchFullText(queryText: string, limit: number, filters: MetadataFilters): Promise<RagHit[]> {
  const orQuery = buildOrTsQuery(queryText);

  let rows: ChunkRow[] = [];

  if (orQuery) {
    const filter = buildMetadataPredicate(filters, 3);
    rows = await query<ChunkRow>(
      `SELECT id, source, source_id, title, content, metadata_json,
              ts_rank(search_vector, to_tsquery('russian', $1)) AS rank
       FROM knowledge_chunks
       WHERE search_vector @@ to_tsquery('russian', $1)${filter.sql}
       ORDER BY rank DESC
       LIMIT $2`,
      [orQuery, limit, ...filter.params]
    );
  }

  if (!rows.length) {
    const filter = buildMetadataPredicate(filters, 3);
    rows = await query<ChunkRow>(
      `SELECT id, source, source_id, title, content, metadata_json,
              ts_rank(search_vector, plainto_tsquery('russian', $1)) AS rank
       FROM knowledge_chunks
       WHERE search_vector @@ plainto_tsquery('russian', $1)${filter.sql}
       ORDER BY rank DESC
       LIMIT $2`,
      [queryText, limit, ...filter.params]
    );
  }

  const maxRank = rows[0]?.rank ?? 1;
  return rows.map((row) => rowToHit(row, maxRank > 0 ? (row.rank ?? 0) / maxRank : 0));
}

async function searchFuzzy(queryText: string, limit: number, filters: MetadataFilters): Promise<RagHit[]> {
  const filter = buildMetadataPredicate(filters, 3);
  const rows = await query<ChunkRow>(
    `SELECT id, source, source_id, title, content, metadata_json,
            GREATEST(
              similarity(title, $1),
              word_similarity($1, title),
              strict_word_similarity($1, title)
            ) AS rank
     FROM knowledge_chunks
     WHERE (title % $1 OR $1 <% title OR $1 <<% title)${filter.sql}
     ORDER BY rank DESC, title ASC
     LIMIT $2`,
    [queryText, limit, ...filter.params]
  );

  return rows.map((row) => rowToHit(row, Math.max(0, Math.min(1, Number(row.rank ?? 0)))));
}

async function searchVector(queryText: string, limit: number, filters: MetadataFilters): Promise<RagHit[]> {
  const queryVector = await embedText(queryText);
  if (!queryVector) return [];

  const filter = buildMetadataPredicate(filters, 3);
  const rows = await query<ChunkRow & { similarity: string | number }>(
    `SELECT id, source, source_id, title, content, metadata_json,
            1 - (embedding <=> $1::vector) AS similarity
     FROM knowledge_chunks
     WHERE embedding IS NOT NULL${filter.sql}
     ORDER BY embedding <=> $1::vector
     LIMIT $2`,
    [vectorLiteral(queryVector), limit, ...filter.params]
  );

  return rows.map((row) => rowToHit(row, Number(row.similarity ?? 0)));
}

function mergeHits(fts: RagHit[], fuzzy: RagHit[], vector: RagHit[]): RagHit[] {
  const map = new Map<string, RagHit>();

  const add = (hit: RagHit, weightedScore: number, exactNameBoost = 0) => {
    const key = hitKey(hit);
    const prev = map.get(key);
    const nextScore = (prev?.score ?? 0) + weightedScore + exactNameBoost;
    map.set(key, { ...hit, score: nextScore, metadata: { ...(prev?.metadata ?? {}), ...(hit.metadata ?? {}) } });
  };

  for (const hit of fts) add(hit, hit.score * 0.30);
  for (const hit of fuzzy) {
    const boost = hit.score >= 0.82 ? 0.18 : hit.score >= 0.68 ? 0.08 : 0;
    add(hit, hit.score * 0.20, boost);
  }
  for (const hit of vector) add(hit, hit.score * 0.50);

  return [...map.values()].sort((a, b) => b.score - a.score).slice(0, TOP_K);
}

async function searchWithFilters(queryText: string, filters: MetadataFilters): Promise<RagHit[]> {
  const candidateLimit = Math.max(TOP_K * 3, 18);
  const [fts, fuzzy, vector] = await Promise.all([
    searchFullText(queryText, candidateLimit, filters),
    searchFuzzy(queryText, candidateLimit, filters),
    searchVector(queryText, candidateLimit, filters),
  ]);

  const merged = mergeHits(fts, fuzzy, vector);
  if (merged.length > 0) return merged;

  const like = `%${queryText.replace(/[%_]/g, "")}%`;
  const filter = buildMetadataPredicate(filters, 3);
  const rows = await query<ChunkRow>(
    `SELECT id, source, source_id, title, content, metadata_json
     FROM knowledge_chunks
     WHERE (title ILIKE $1 OR content ILIKE $1)${filter.sql}
     LIMIT $2`,
    [like, TOP_K, ...filter.params]
  );

  return rows.map((row, i) => rowToHit(row, 0.2 - i * 0.02));
}

export async function searchKnowledge(queryText: string, options: SearchOptions = {}): Promise<RagHit[]> {
  const trimmed = queryText.trim();
  if (!trimmed) return [];

  const filters =
    options.filters ?? (options.inferFilters === false ? {} : inferMetadataFilters(trimmed));
  const hits = await searchWithFilters(trimmed, filters);
  if (hits.length > 0 || !hasFilters(filters)) return hits;

  return searchWithFilters(trimmed, {});
}

export function bestScore(hits: RagHit[]): number {
  return hits[0]?.score ?? 0;
}
