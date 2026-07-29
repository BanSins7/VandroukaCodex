DO $$
BEGIN
  IF to_regclass('route_legs') IS NULL THEN
    RETURN;
  END IF;

  ALTER TABLE route_legs
    DROP CONSTRAINT IF EXISTS route_legs_mode_check;

  ALTER TABLE route_legs
    ADD CONSTRAINT route_legs_mode_check
    CHECK (mode IN ('drive', 'bus', 'train', 'flight', 'walk', 'transit'));
END
$$;
