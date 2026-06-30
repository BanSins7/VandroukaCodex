CREATE INDEX IF NOT EXISTS idx_knowledge_chunks_metadata_json
  ON knowledge_chunks USING gin (metadata_json);
