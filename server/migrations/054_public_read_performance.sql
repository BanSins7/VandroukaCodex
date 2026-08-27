-- Public read-path performance support for the catalog.
-- The catalog dedupe policy compares rounded coordinates for each candidate;
-- this partial expression index lets PostgreSQL narrow duplicate probes before
-- evaluating the more expensive normalized-name expression.
CREATE INDEX IF NOT EXISTS idx_location_catalog_public_coords_id
  ON public.location_catalog ((round(lat, 4)), (round(lng, 4)), id)
  WHERE is_active = true AND content_status = 'published';

CREATE INDEX IF NOT EXISTS idx_location_catalog_public_city
  ON public.location_catalog (city)
  WHERE is_active = true AND content_status = 'published' AND city IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_location_catalog_public_sort
  ON public.location_catalog (category, city, id)
  WHERE is_active = true AND content_status = 'published';
