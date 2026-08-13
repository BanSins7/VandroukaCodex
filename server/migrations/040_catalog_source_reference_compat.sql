-- Repair local/legacy schemas where migration 035 was recorded before these
-- two nullable provenance columns were created.
ALTER TABLE location_catalog
  ADD COLUMN IF NOT EXISTS entry_fee_source_reference TEXT,
  ADD COLUMN IF NOT EXISTS working_hours_source_reference TEXT;
