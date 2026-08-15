import "../src/env.js";
import { query } from "../src/db.js";

async function main() {
  const extension = await query<{ extversion: string }>(
    "SELECT extversion FROM pg_extension WHERE extname = 'vector'"
  );
  if (!extension[0]) throw new Error("pgvector extension is not installed in this database");

  const column = await query<{ type_name: string }>(
    `SELECT format_type(a.atttypid, a.atttypmod) AS type_name
     FROM pg_attribute a
     JOIN pg_class c ON c.oid = a.attrelid
     JOIN pg_namespace n ON n.oid = c.relnamespace
     WHERE n.nspname = current_schema()
       AND c.relname = 'knowledge_chunks'
       AND a.attname = 'embedding'
       AND a.attnum > 0
       AND NOT a.attisdropped`
  );
  if (column[0]?.type_name !== "vector(1536)") {
    throw new Error(`knowledge_chunks.embedding has unexpected type: ${column[0]?.type_name ?? "missing"}`);
  }

  const index = await query<{ indexname: string }>(
    `SELECT indexname
     FROM pg_indexes
     WHERE schemaname = current_schema()
       AND tablename = 'knowledge_chunks'
       AND indexname = 'idx_knowledge_chunks_embedding_hnsw'`
  );
  if (!index[0]) throw new Error("HNSW index idx_knowledge_chunks_embedding_hnsw is missing");

  const counts = await query<{
    total: string;
    vectors: string;
    locations: string;
    location_vectors: string;
  }>(
    `SELECT
       count(*)::text AS total,
       count(*) FILTER (WHERE embedding IS NOT NULL)::text AS vectors,
       count(*) FILTER (WHERE source = 'location_catalog')::text AS locations,
       count(*) FILTER (WHERE source = 'location_catalog' AND embedding IS NOT NULL)::text AS location_vectors
     FROM knowledge_chunks`
  );

  const row = counts[0]!;
  console.log(
    `[rag-pgvector] PASS extension=${extension[0].extversion} column=${column[0].type_name} hnsw=yes ` +
    `chunks=${row.total} vectors=${row.vectors} locations=${row.locations} locationVectors=${row.location_vectors}`
  );
}

main().then(() => process.exit(0)).catch((error) => {
  console.error("[rag-pgvector] FAIL", error);
  process.exit(1);
});
