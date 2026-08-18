-- Keep the public tourist catalog focused on visitor POIs and hide duplicate imports.
-- Rows are archived rather than physically deleted so historical trip references stay valid.

UPDATE location_catalog lc
SET is_active = false,
    content_status = 'archived',
    rag_status = 'pending'
WHERE lc.is_active = true
  AND lc.content_status = 'published'
  AND lower(COALESCE(lc.name_ru, lc.name, '')) ~
    '(университет|академи[яи]|институт|факультет|колледж|школ[аы]|гимнази|лицей|больниц|поликлиник|рнпц|медицинск(ий|ая|ое)[[:space:]]+центр|центр[[:space:]]+хирург|роддом|диспансер|амбулатор|university|academy|faculty|college|hospital|polyclinic|clinic|medical[[:space:]]+center)'
  AND lower(COALESCE(lc.name_ru, lc.name, '')) !~
    '(музей|галере|экспозиц|мемориал|памятник|museum|gallery|memorial)';

WITH ranked AS (
  SELECT
    lc.id,
    row_number() OVER (
      PARTITION BY
        lower(regexp_replace(COALESCE(NULLIF(lc.name_ru, ''), lc.name), '[^[:alnum:]]+', '', 'g')),
        round(lc.lat, 4),
        round(lc.lng, 4)
      ORDER BY
        CASE WHEN EXISTS (
          SELECT 1
          FROM location_catalog_photos lcp
          WHERE lcp.catalog_id = lc.id
            AND lcp.is_approved = true
        ) THEN 0 ELSE 1 END,
        CASE WHEN lc.source_url ILIKE '%belarus.travel%' THEN 1 ELSE 0 END,
        length(COALESCE(lc.description_ru, lc.description, '')) DESC,
        lc.id ASC
    ) AS duplicate_rank
  FROM location_catalog lc
  WHERE lc.is_active = true
    AND lc.content_status = 'published'
), duplicates AS (
  SELECT id FROM ranked WHERE duplicate_rank > 1
)
UPDATE location_catalog lc
SET is_active = false,
    content_status = 'archived',
    rag_status = 'pending'
FROM duplicates d
WHERE lc.id = d.id;

-- Remove stale RAG chunks for rows hidden above so Alesya sees the same tourist set
-- immediately after migration, even before a full re-index.
DELETE FROM knowledge_chunks kc
WHERE kc.source = 'location_catalog'
  AND EXISTS (
    SELECT 1
    FROM location_catalog lc
    WHERE lc.id = kc.source_id
      AND (lc.is_active = false OR lc.content_status <> 'published')
  );
