-- Prompt 11 compatibility repair: all current and legacy membership insert paths
-- may omit the additive membership_id column. Populate it before NOT NULL checks.

CREATE OR REPLACE FUNCTION ensure_trip_member_membership_id_034()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.membership_id IS NULL OR btrim(NEW.membership_id) = '' THEN
    NEW.membership_id := 'membership-' || md5(NEW.trip_id::text || ':' || NEW.user_id::text);
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trip_members_membership_id_034_trigger ON trip_members;
CREATE TRIGGER trip_members_membership_id_034_trigger
BEFORE INSERT ON trip_members
FOR EACH ROW
EXECUTE FUNCTION ensure_trip_member_membership_id_034();

UPDATE trip_members
SET membership_id = 'membership-' || md5(trip_id::text || ':' || user_id::text)
WHERE membership_id IS NULL OR btrim(membership_id) = '';
