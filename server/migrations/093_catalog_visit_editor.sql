-- Wave 4: catalog visiting fields, purely additive. No finance, billing or payment tables touched.
ALTER TABLE public.location_catalog
  ADD COLUMN IF NOT EXISTS entry_fee_usd NUMERIC(12,2),
  ADD COLUMN IF NOT EXISTS entry_fee_eur NUMERIC(12,2),
  ADD COLUMN IF NOT EXISTS entry_fee_cny NUMERIC(12,2),
  ADD COLUMN IF NOT EXISTS duration_max_minutes INTEGER;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='location_catalog_visiting_currency_nonnegative') THEN
    ALTER TABLE public.location_catalog ADD CONSTRAINT location_catalog_visiting_currency_nonnegative
    CHECK ((entry_fee_usd IS NULL OR entry_fee_usd >= 0) AND
           (entry_fee_eur IS NULL OR entry_fee_eur >= 0) AND
           (entry_fee_cny IS NULL OR entry_fee_cny >= 0));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='location_catalog_visit_duration_range') THEN
    ALTER TABLE public.location_catalog ADD CONSTRAINT location_catalog_visit_duration_range
    CHECK (duration_max_minutes IS NULL OR duration_max_minutes BETWEEN 1 AND 10080);
  END IF;
END $$;
