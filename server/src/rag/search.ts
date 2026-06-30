import { query } from "../db.js";
import { cosineSimilarity, embedText } from "./embeddings.js";
import type { RagHit } from "./types.js";

type ChunkRow = {
  id: string;
  source: string;
  title: string;
  content: string;
  metadata_json: Record<string, unknown>;
  embedding_json: number[] | null;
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

function parseEmbedding(raw: unknown): number[] | null {
  if (!raw) return null;
  if (Array.isArray(raw)) return raw as number[];
  if (typeof raw === "string") {
    try {
      const parsed = JSON.parse(raw) as unknown;
      return Array.isArray(parsed) ? (parsed as number[]) : null;
    } catch {
      return null;
    }
  }
  return null;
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

async function searchFullText(queryText: string, limit: number, filters: MetadataFilters): Promise<RagHit[]> {
  const orQuery = buildOrTsQuery(queryText);

  let rows: ChunkRow[] = [];

  if (orQuery) {
    const filter = buildMetadataPredicate(filters, 3);
    rows = await query<ChunkRow>(
      `SELECT id, source, title, content, metadata_json, embedding_json,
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
      `SELECT id, source, title, content, metadata_json, embedding_json,
              ts_rank(search_vector, plainto_tsquery('russian', $1)) AS rank
       FROM knowledge_chunks
       WHERE search_vector @@ plainto_tsquery('russian', $1)${filter.sql}
       ORDER BY rank DESC
       LIMIT $2`,
      [queryText, limit, ...filter.params]
    );
  }

  const maxRank = rows[0]?.rank ?? 1;
  return rows.map((row) => ({
    id: row.id,
    source: row.source as RagHit["source"],
    title: row.title,
    content: row.content,
    score: maxRank > 0 ? (row.rank ?? 0) / maxRank : 0,
    metadata: row.metadata_json,
  }));
}

async function searchVector(queryText: string, limit: number, filters: MetadataFilters): Promise<RagHit[]> {
  const queryVector = await embedText(queryText);
  if (!queryVector) return [];

  const filter = buildMetadataPredicate(filters, 1);
  const rows = await query<ChunkRow>(
    `SELECT id, source, title, content, metadata_json, embedding_json
     FROM knowledge_chunks
     WHERE embedding_json IS NOT NULL${filter.sql}
     LIMIT 500`,
    filter.params
  );

  const scored: RagHit[] = rows
    .map((row) => {
      const embedding = parseEmbedding(row.embedding_json);
      if (!embedding) return null;
      const hit: RagHit = {
        id: row.id,
        source: row.source as RagHit["source"],
        title: row.title,
        content: row.content,
        score: cosineSimilarity(queryVector, embedding),
        metadata: row.metadata_json,
      };
      return hit;
    })
    .filter((hit): hit is RagHit => hit !== null)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);

  return scored;
}

function mergeHits(fts: RagHit[], vector: RagHit[]): RagHit[] {
  const map = new Map<string, RagHit>();

  for (const hit of fts) {
    map.set(hit.id, { ...hit, score: hit.score * 0.35 });
  }

  for (const hit of vector) {
    const prev = map.get(hit.id);
    map.set(hit.id, {
      ...hit,
      score: (prev?.score ?? 0) + hit.score * 0.65,
    });
  }

  return [...map.values()].sort((a, b) => b.score - a.score).slice(0, TOP_K);
}

async function searchWithFilters(queryText: string, filters: MetadataFilters): Promise<RagHit[]> {
  const [fts, vector] = await Promise.all([
    searchFullText(queryText, TOP_K, filters),
    searchVector(queryText, TOP_K, filters),
  ]);

  const merged = mergeHits(fts, vector);
  if (merged.length > 0) return merged;

  const like = `%${queryText.replace(/[%_]/g, "")}%`;
  const filter = buildMetadataPredicate(filters, 3);
  const rows = await query<ChunkRow>(
    `SELECT id, source, title, content, metadata_json, embedding_json
     FROM knowledge_chunks
     WHERE (title ILIKE $1 OR content ILIKE $1)${filter.sql}
     LIMIT $2`,
    [like, TOP_K, ...filter.params]
  );

  return rows.map((row, i) => ({
    id: row.id,
    source: row.source as RagHit["source"],
    title: row.title,
    content: row.content,
    score: 0.2 - i * 0.02,
    metadata: row.metadata_json,
  }));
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
