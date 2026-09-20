-- Repair hidden/duplicate knowledge_chunks rows and rebuild indexes.
-- knowledge_chunks is derived RAG data; one logical row must exist per id.

SET LOCAL enable_indexscan = off;
SET LOCAL enable_indexonlyscan = off;
SET LOCAL enable_bitmapscan = off;

DO $$
DECLARE
  extra_rows bigint;
BEGIN
  SELECT count(*) - count(DISTINCT id)
  INTO extra_rows
  FROM knowledge_chunks;

  RAISE NOTICE 'knowledge_chunks duplicate extra rows before repair: %', extra_rows;
END
$$;

WITH ranked AS (
  SELECT
    ctid,
    id,
    row_number() OVER (
      PARTITION BY id
      ORDER BY updated_at DESC NULLS LAST,
               created_at DESC NULLS LAST,
               ctid DESC
    ) AS rn
  FROM knowledge_chunks
)
DELETE FROM knowledge_chunks kc
USING ranked r
WHERE kc.ctid = r.ctid
  AND r.rn > 1;

REINDEX TABLE knowledge_chunks;

ANALYZE knowledge_chunks;