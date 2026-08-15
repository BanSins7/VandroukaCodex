-- Fuzzy title search for hybrid RAG. pg_trgm is already used by location_catalog,
-- but keep the extension declaration idempotent for installations that skipped old migrations.
CREATE EXTENSION IF NOT EXISTS pg_trgm;

CREATE INDEX IF NOT EXISTS idx_knowledge_chunks_title_trgm
  ON knowledge_chunks USING gin (title gin_trgm_ops);
