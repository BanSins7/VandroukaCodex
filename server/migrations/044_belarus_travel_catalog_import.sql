-- Belarus.travel catalog import metadata. Additive only; canonical catalog remains location_catalog.
ALTER TABLE location_catalog ADD COLUMN IF NOT EXISTS price_details TEXT;
ALTER TABLE location_catalog ADD COLUMN IF NOT EXISTS contact_website TEXT;
ALTER TABLE location_catalog ADD COLUMN IF NOT EXISTS contact_email TEXT;
ALTER TABLE location_catalog ADD COLUMN IF NOT EXISTS contact_phone TEXT;
ALTER TABLE location_catalog ADD COLUMN IF NOT EXISTS source_tags TEXT[] NOT NULL DEFAULT '{}';

CREATE INDEX IF NOT EXISTS location_catalog_source_url_idx
  ON location_catalog (source_url) WHERE source_url IS NOT NULL;
CREATE INDEX IF NOT EXISTS location_catalog_source_tags_idx
  ON location_catalog USING GIN (source_tags);
