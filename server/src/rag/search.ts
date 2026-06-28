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

async function searchFullText(queryText: string, limit: number): Promise<RagHit[]> {
  const orQuery = buildOrTsQuery(queryText);

  let rows: ChunkRow[] = [];

  if (orQuery) {
    rows = await query<ChunkRow>(
      `SELECT id, source, title, content, metadata_json, embedding_json,
              ts_rank(search_vector, to_tsquery('russian', $1)) AS rank
       FROM knowledge_chunks
       WHERE search_vector @@ to_tsquery('russian', $1)
       ORDER BY rank DESC
       LIMIT $2`,
      [orQuery, limit]
    );
  }

  if (!rows.length) {
    rows = await query<ChunkRow>(
      `SELECT id, source, title, content, metadata_json, embedding_json,
              ts_rank(search_vector, plainto_tsquery('russian', $1)) AS rank
       FROM knowledge_chunks
       WHERE search_vector @@ plainto_tsquery('russian', $1)
       ORDER BY rank DESC
       LIMIT $2`,
      [queryText, limit]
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

async function searchVector(queryText: string, limit: number): Promise<RagHit[]> {
  const queryVector = await embedText(queryText);
  if (!queryVector) return [];

  const rows = await query<ChunkRow>(
    `SELECT id, source, title, content, metadata_json, embedding_json
     FROM knowledge_chunks
     WHERE embedding_json IS NOT NULL
     LIMIT 500`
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

export async function searchKnowledge(queryText: string): Promise<RagHit[]> {
  const trimmed = queryText.trim();
  if (!trimmed) return [];

  const [fts, vector] = await Promise.all([
    searchFullText(trimmed, TOP_K),
    searchVector(trimmed, TOP_K),
  ]);

  const merged = mergeHits(fts, vector);
  if (merged.length > 0) return merged;

  // Fallback: ILIKE for short queries / typos
  const like = `%${trimmed.replace(/[%_]/g, "")}%`;
  const rows = await query<ChunkRow>(
    `SELECT id, source, title, content, metadata_json, embedding_json
     FROM knowledge_chunks
     WHERE title ILIKE $1 OR content ILIKE $1
     LIMIT $2`,
    [like, TOP_K]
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

export function bestScore(hits: RagHit[]): number {
  return hits[0]?.score ?? 0;
}
