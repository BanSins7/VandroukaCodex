ALTER TABLE location_catalog ADD COLUMN IF NOT EXISTS name_ru TEXT;
ALTER TABLE location_catalog ADD COLUMN IF NOT EXISTS name_be TEXT;
ALTER TABLE location_catalog ADD COLUMN IF NOT EXISTS name_zh TEXT;

UPDATE location_catalog
SET
  name_ru = COALESCE(NULLIF(name_ru, ''), NULLIF(name, ''), id),
  name_be = COALESCE(NULLIF(name_be, ''), NULLIF(name_ru, ''), NULLIF(name, ''), id),
  name_zh = COALESCE(NULLIF(name_zh, ''), NULLIF(name_ru, ''), NULLIF(name, ''), id)
WHERE name_ru IS NULL
   OR name_ru = ''
   OR name_be IS NULL
   OR name_be = ''
   OR name_zh IS NULL
   OR name_zh = '';

CREATE INDEX IF NOT EXISTS location_catalog_name_ru_trgm_idx
  ON location_catalog USING gin (name_ru gin_trgm_ops);

CREATE INDEX IF NOT EXISTS location_catalog_name_be_trgm_idx
  ON location_catalog USING gin (name_be gin_trgm_ops);

CREATE INDEX IF NOT EXISTS location_catalog_name_zh_trgm_idx
  ON location_catalog USING gin (name_zh gin_trgm_ops);
