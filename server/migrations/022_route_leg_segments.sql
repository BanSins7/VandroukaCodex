-- Preserve concrete public-transport segment details for aggregate transit legs.

ALTER TABLE route_legs
  ADD COLUMN IF NOT EXISTS segments_json JSONB;
