-- Binary WebP photos for catalog locations (no external URL dependency at runtime).

CREATE TABLE IF NOT EXISTS location_catalog_photos (
  catalog_id TEXT PRIMARY KEY REFERENCES location_catalog(id) ON DELETE CASCADE,
  webp BYTEA NOT NULL,
  width INTEGER NOT NULL,
  height INTEGER NOT NULL,
  byte_size INTEGER NOT NULL,
  content_hash TEXT NOT NULL,
  source_url TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS location_catalog_photos_hash_idx
  ON location_catalog_photos(content_hash);
