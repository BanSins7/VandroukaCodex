-- Native pgvector storage for RAG embeddings.
-- Keep embedding_json during the transition so rollback does not require re-embedding.

CREATE EXTENSION IF NOT EXISTS vector;

ALTER TABLE knowledge_chunks
  ADD COLUMN IF NOT EXISTS embedding vector(1536);

-- Reuse already-paid embeddings from the legacy JSONB column.
UPDATE knowledge_chunks
SET embedding = embedding_json::text::vector
WHERE embedding IS NULL
  AND embedding_json IS NOT NULL
  AND jsonb_typeof(embedding_json) = 'array';

CREATE INDEX IF NOT EXISTS idx_knowledge_chunks_embedding_hnsw
  ON knowledge_chunks USING hnsw (embedding vector_cosine_ops);
