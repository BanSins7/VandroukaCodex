-- Wizard / onboarding JSON for trip creation flow (stored per trip)

ALTER TABLE trips ADD COLUMN IF NOT EXISTS creation_state_json JSONB;

CREATE INDEX IF NOT EXISTS idx_trips_creation_state
  ON trips USING gin (creation_state_json);
