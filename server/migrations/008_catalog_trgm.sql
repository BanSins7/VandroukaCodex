-- Accelerate ILIKE search on location catalog (name, description, city, region, name_en)
CREATE EXTENSION IF NOT EXISTS pg_trgm;

CREATE INDEX IF NOT EXISTS location_catalog_name_trgm_idx
  ON location_catalog USING gin (name gin_trgm_ops);

CREATE INDEX IF NOT EXISTS location_catalog_description_trgm_idx
  ON location_catalog USING gin (description gin_trgm_ops);

CREATE INDEX IF NOT EXISTS location_catalog_city_trgm_idx
  ON location_catalog USING gin (city gin_trgm_ops);

CREATE INDEX IF NOT EXISTS location_catalog_region_trgm_idx
  ON location_catalog USING gin (region gin_trgm_ops);

CREATE INDEX IF NOT EXISTS location_catalog_name_en_trgm_idx
  ON location_catalog USING gin (name_en gin_trgm_ops);
