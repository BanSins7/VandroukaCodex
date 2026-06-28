-- Extended location catalog fields for PLACES_400 attractions

ALTER TABLE location_catalog ADD COLUMN IF NOT EXISTS city TEXT;
ALTER TABLE location_catalog ADD COLUMN IF NOT EXISTS region TEXT;
ALTER TABLE location_catalog ADD COLUMN IF NOT EXISTS source_category TEXT;
ALTER TABLE location_catalog ADD COLUMN IF NOT EXISTS entry_fee NUMERIC(10, 2);
ALTER TABLE location_catalog ADD COLUMN IF NOT EXISTS working_hours TEXT;
ALTER TABLE location_catalog ADD COLUMN IF NOT EXISTS best_season TEXT;
ALTER TABLE location_catalog ADD COLUMN IF NOT EXISTS name_en TEXT;

CREATE INDEX IF NOT EXISTS idx_location_catalog_region ON location_catalog (region);
CREATE INDEX IF NOT EXISTS idx_location_catalog_city ON location_catalog (city);
