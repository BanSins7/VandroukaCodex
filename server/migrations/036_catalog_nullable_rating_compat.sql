-- Compatibility repair for package 05 on the historical schema.
-- Unknown ratings are represented as NULL; the original 001 baseline made
-- location_catalog.rating NOT NULL before provenance metadata existed.

ALTER TABLE location_catalog
  ALTER COLUMN rating DROP NOT NULL;
