-- Non-destructive metadata for generated route stops and estimated budget items.

ALTER TABLE route_stops
  ADD COLUMN IF NOT EXISTS stop_type TEXT NOT NULL DEFAULT 'attraction',
  ADD COLUMN IF NOT EXISTS place_id TEXT,
  ADD COLUMN IF NOT EXISTS city TEXT,
  ADD COLUMN IF NOT EXISTS region TEXT,
  ADD COLUMN IF NOT EXISTS source TEXT NOT NULL DEFAULT 'site-places',
  ADD COLUMN IF NOT EXISTS requires_user_choice BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS action_url TEXT,
  ADD COLUMN IF NOT EXISTS cost_json JSONB,
  ADD COLUMN IF NOT EXISTS estimated_duration_minutes INT;

UPDATE route_stops
SET stop_type = COALESCE(NULLIF(stop_type, ''), 'attraction'),
    source = COALESCE(NULLIF(source, ''), 'site-places')
WHERE stop_type IS NULL
   OR stop_type = ''
   OR source IS NULL
   OR source = '';

ALTER TABLE budget_expenses
  ADD COLUMN IF NOT EXISTS estimated BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS source TEXT,
  ADD COLUMN IF NOT EXISTS day INT,
  ADD COLUMN IF NOT EXISTS item_type TEXT;

CREATE INDEX IF NOT EXISTS route_stops_trip_type_idx ON route_stops(trip_id, stop_type, position);
CREATE INDEX IF NOT EXISTS budget_expenses_trip_item_type_idx ON budget_expenses(trip_id, item_type);
