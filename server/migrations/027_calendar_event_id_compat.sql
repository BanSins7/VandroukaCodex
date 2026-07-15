-- Calendar route synchronization uses deterministic cal-stop-*/cal-leg-* IDs.
-- UUID production compatibility originally created this column as UUID, which
-- rejects those stable IDs. Text preserves existing UUID values losslessly.

ALTER TABLE calendar_events
  ALTER COLUMN id TYPE TEXT USING id::text;
