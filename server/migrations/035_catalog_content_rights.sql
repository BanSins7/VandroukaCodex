-- Package 05: additive catalog lifecycle, provenance, freshness, and photo-rights metadata.
-- Existing catalog rows and stored bytes are preserved. Unknown legacy rows fail closed as pending.

ALTER TABLE location_catalog ADD COLUMN IF NOT EXISTS content_status TEXT NOT NULL DEFAULT 'pending';
ALTER TABLE location_catalog ADD COLUMN IF NOT EXISTS source_url TEXT;
ALTER TABLE location_catalog ADD COLUMN IF NOT EXISTS source_reference TEXT;
ALTER TABLE location_catalog ADD COLUMN IF NOT EXISTS source_fetched_at TIMESTAMPTZ;
ALTER TABLE location_catalog ADD COLUMN IF NOT EXISTS source_verified_at TIMESTAMPTZ;
ALTER TABLE location_catalog ADD COLUMN IF NOT EXISTS last_verified_at TIMESTAMPTZ;
ALTER TABLE location_catalog ADD COLUMN IF NOT EXISTS stale_after TIMESTAMPTZ;
ALTER TABLE location_catalog ADD COLUMN IF NOT EXISTS moderated_by TEXT;
ALTER TABLE location_catalog ADD COLUMN IF NOT EXISTS moderated_at TIMESTAMPTZ;
ALTER TABLE location_catalog ADD COLUMN IF NOT EXISTS address TEXT;
ALTER TABLE location_catalog ADD COLUMN IF NOT EXISTS geocoding_source TEXT;
ALTER TABLE location_catalog ADD COLUMN IF NOT EXISTS description_ru TEXT;
ALTER TABLE location_catalog ADD COLUMN IF NOT EXISTS description_en TEXT;
ALTER TABLE location_catalog ADD COLUMN IF NOT EXISTS description_be TEXT;
ALTER TABLE location_catalog ADD COLUMN IF NOT EXISTS description_zh TEXT;
ALTER TABLE location_catalog ADD COLUMN IF NOT EXISTS locale_fallbacks TEXT[] NOT NULL DEFAULT '{}';
ALTER TABLE location_catalog ADD COLUMN IF NOT EXISTS rating_source_url TEXT;
ALTER TABLE location_catalog ADD COLUMN IF NOT EXISTS rating_scale NUMERIC(8, 2);
ALTER TABLE location_catalog ADD COLUMN IF NOT EXISTS rating_count INTEGER;
ALTER TABLE location_catalog ADD COLUMN IF NOT EXISTS rating_verified_at TIMESTAMPTZ;
ALTER TABLE location_catalog ADD COLUMN IF NOT EXISTS duration_minutes INTEGER;
ALTER TABLE location_catalog ADD COLUMN IF NOT EXISTS duration_source TEXT;
ALTER TABLE location_catalog ADD COLUMN IF NOT EXISTS duration_verified_at TIMESTAMPTZ;
ALTER TABLE location_catalog ADD COLUMN IF NOT EXISTS entry_fee_source_url TEXT;
ALTER TABLE location_catalog ADD COLUMN IF NOT EXISTS entry_fee_source_reference TEXT;
ALTER TABLE location_catalog ADD COLUMN IF NOT EXISTS entry_fee_verified_at TIMESTAMPTZ;
ALTER TABLE location_catalog ADD COLUMN IF NOT EXISTS working_hours_source_url TEXT;
ALTER TABLE location_catalog ADD COLUMN IF NOT EXISTS working_hours_source_reference TEXT;
ALTER TABLE location_catalog ADD COLUMN IF NOT EXISTS working_hours_verified_at TIMESTAMPTZ;
ALTER TABLE location_catalog ADD COLUMN IF NOT EXISTS photo_source_url TEXT;
ALTER TABLE location_catalog ADD COLUMN IF NOT EXISTS photo_attribution TEXT;
ALTER TABLE location_catalog ADD COLUMN IF NOT EXISTS photo_license_code TEXT;
ALTER TABLE location_catalog ADD COLUMN IF NOT EXISTS photo_license_url TEXT;
ALTER TABLE location_catalog ADD COLUMN IF NOT EXISTS photo_verified_at TIMESTAMPTZ;
ALTER TABLE location_catalog ADD COLUMN IF NOT EXISTS photo_approved BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE location_catalog ADD COLUMN IF NOT EXISTS rag_status TEXT NOT NULL DEFAULT 'pending';
ALTER TABLE location_catalog ADD COLUMN IF NOT EXISTS rag_indexed_at TIMESTAMPTZ;

ALTER TABLE location_catalog_photos ADD COLUMN IF NOT EXISTS attribution TEXT;
ALTER TABLE location_catalog_photos ADD COLUMN IF NOT EXISTS license_code TEXT;
ALTER TABLE location_catalog_photos ADD COLUMN IF NOT EXISTS license_url TEXT;
ALTER TABLE location_catalog_photos ADD COLUMN IF NOT EXISTS source_page_url TEXT;
ALTER TABLE location_catalog_photos ADD COLUMN IF NOT EXISTS verified_at TIMESTAMPTZ;
ALTER TABLE location_catalog_photos ADD COLUMN IF NOT EXISTS is_approved BOOLEAN NOT NULL DEFAULT false;

UPDATE location_catalog
SET
  content_status = CASE WHEN is_active THEN 'pending' ELSE 'archived' END,
  description_ru = COALESCE(NULLIF(description_ru, ''), NULLIF(description, '')),
  rag_status = 'pending'
WHERE source_reference IS NULL;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'location_catalog_content_status_check') THEN
    ALTER TABLE location_catalog ADD CONSTRAINT location_catalog_content_status_check
      CHECK (content_status IN ('draft', 'pending', 'published', 'rejected', 'archived'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'location_catalog_rag_status_check') THEN
    ALTER TABLE location_catalog ADD CONSTRAINT location_catalog_rag_status_check
      CHECK (rag_status IN ('pending', 'indexed'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'location_catalog_rating_metadata_check') THEN
    ALTER TABLE location_catalog ADD CONSTRAINT location_catalog_rating_metadata_check CHECK (
      (rating_scale IS NULL OR rating_scale > 0)
      AND (rating_count IS NULL OR rating_count >= 0)
    );
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'location_catalog_duration_minutes_check') THEN
    ALTER TABLE location_catalog ADD CONSTRAINT location_catalog_duration_minutes_check
      CHECK (duration_minutes IS NULL OR duration_minutes BETWEEN 1 AND 10080);
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS location_catalog_public_order_idx
  ON location_catalog (content_status, is_active, category, city, name, id);
CREATE INDEX IF NOT EXISTS location_catalog_price_filter_idx
  ON location_catalog (entry_fee) WHERE content_status = 'published' AND is_active = true;
CREATE INDEX IF NOT EXISTS location_catalog_rag_status_idx
  ON location_catalog (rag_status) WHERE content_status = 'published' AND is_active = true;

-- Restore/rollback procedure: restore a pre-migration backup when columns must be removed.
-- Automatic down migration is intentionally omitted because it would discard moderation metadata.
