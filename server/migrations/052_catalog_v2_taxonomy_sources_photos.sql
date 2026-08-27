ALTER TABLE public.location_catalog
  ADD COLUMN IF NOT EXISTS theme_tags text[] NOT NULL DEFAULT ARRAY[]::text[],
  ADD COLUMN IF NOT EXISTS aliases text[] NOT NULL DEFAULT ARRAY[]::text[],
  ADD COLUMN IF NOT EXISTS unesco_status text,
  ADD COLUMN IF NOT EXISTS protected_area_tags text[] NOT NULL DEFAULT ARRAY[]::text[],
  ADD COLUMN IF NOT EXISTS alesya_enabled boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS taxonomy_verified_at timestamptz,
  ADD COLUMN IF NOT EXISTS catalog_version smallint NOT NULL DEFAULT 2;

CREATE INDEX IF NOT EXISTS idx_location_catalog_theme_tags_gin
  ON public.location_catalog USING gin (theme_tags);
CREATE INDEX IF NOT EXISTS idx_location_catalog_aliases_gin
  ON public.location_catalog USING gin (aliases);
CREATE INDEX IF NOT EXISTS idx_location_catalog_protected_area_tags_gin
  ON public.location_catalog USING gin (protected_area_tags);
CREATE INDEX IF NOT EXISTS idx_location_catalog_alesya_public
  ON public.location_catalog (alesya_enabled, content_status, is_active);

CREATE TABLE IF NOT EXISTS public.location_catalog_import_runs (
  run_id text PRIMARY KEY,
  source_name text NOT NULL,
  status text NOT NULL DEFAULT 'running',
  started_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz,
  rolled_back_at timestamptz,
  metadata_json jsonb NOT NULL DEFAULT '{}'::jsonb
);

CREATE TABLE IF NOT EXISTS public.location_catalog_change_history (
  id bigserial PRIMARY KEY,
  run_id text NOT NULL REFERENCES public.location_catalog_import_runs(run_id) ON DELETE CASCADE,
  catalog_id text NOT NULL,
  action text NOT NULL,
  before_json jsonb,
  after_json jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_location_catalog_change_history_run
  ON public.location_catalog_change_history (run_id, id DESC);

CREATE TABLE IF NOT EXISTS public.location_catalog_sources (
  id bigserial PRIMARY KEY,
  catalog_id text NOT NULL REFERENCES public.location_catalog(id) ON DELETE CASCADE,
  source_name text NOT NULL,
  source_url text NOT NULL,
  source_type text NOT NULL,
  fetched_at timestamptz,
  verified_at timestamptz,
  content_hash text,
  is_primary boolean NOT NULL DEFAULT false,
  metadata_json jsonb NOT NULL DEFAULT '{}'::jsonb,
  import_run_id text REFERENCES public.location_catalog_import_runs(run_id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (catalog_id, source_url)
);
CREATE INDEX IF NOT EXISTS idx_location_catalog_sources_catalog
  ON public.location_catalog_sources (catalog_id, source_type);

CREATE TABLE IF NOT EXISTS public.location_catalog_photo_candidates (
  id bigserial PRIMARY KEY,
  catalog_id text NOT NULL REFERENCES public.location_catalog(id) ON DELETE CASCADE,
  provider text NOT NULL,
  provider_asset_id text NOT NULL,
  title text,
  source_page_url text NOT NULL,
  image_url text NOT NULL,
  preview_url text,
  author text,
  author_url text,
  license_code text,
  license_url text,
  attribution text,
  width integer,
  height integer,
  score numeric(8,3) NOT NULL DEFAULT 0,
  rights_verified boolean NOT NULL DEFAULT false,
  status text NOT NULL DEFAULT 'candidate',
  discovered_at timestamptz NOT NULL DEFAULT now(),
  verified_at timestamptz,
  metadata_json jsonb NOT NULL DEFAULT '{}'::jsonb,
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (catalog_id, provider, provider_asset_id)
);
CREATE INDEX IF NOT EXISTS idx_location_catalog_photo_candidates_catalog_status
  ON public.location_catalog_photo_candidates (catalog_id, status, score DESC);

CREATE TABLE IF NOT EXISTS public.location_catalog_photo_history (
  id bigserial PRIMARY KEY,
  catalog_id text NOT NULL REFERENCES public.location_catalog(id) ON DELETE CASCADE,
  had_stored_photo boolean NOT NULL DEFAULT true,
  webp bytea,
  width integer,
  height integer,
  byte_size integer,
  content_hash text,
  source_url text,
  attribution text,
  license_code text,
  license_url text,
  source_page_url text,
  verified_at timestamptz,
  is_approved boolean NOT NULL DEFAULT false,
  legacy_image text NOT NULL DEFAULT '',
  legacy_photo_source_url text,
  legacy_photo_attribution text,
  legacy_photo_license_code text,
  legacy_photo_license_url text,
  legacy_photo_verified_at timestamptz,
  legacy_photo_approved boolean NOT NULL DEFAULT false,
  archived_at timestamptz NOT NULL DEFAULT now(),
  archived_reason text NOT NULL DEFAULT 'photo-replaced',
  replaced_by_candidate_id bigint REFERENCES public.location_catalog_photo_candidates(id) ON DELETE SET NULL,
  CONSTRAINT location_catalog_photo_history_payload_check CHECK (
    had_stored_photo = false OR (
      webp IS NOT NULL AND width IS NOT NULL AND height IS NOT NULL AND
      byte_size IS NOT NULL AND content_hash IS NOT NULL
    )
  )
);
CREATE INDEX IF NOT EXISTS idx_location_catalog_photo_history_catalog
  ON public.location_catalog_photo_history (catalog_id, archived_at DESC);
