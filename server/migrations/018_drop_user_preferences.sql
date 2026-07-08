-- Drop user-level travel preferences column.
-- The TravelPreferences mechanic has been removed from the client and server;
-- users.preferences_json is no longer read or written anywhere.
-- Note: trip_members.preferences_json (per-trip-member dietary/equipment notes)
-- is a separate mechanic and is intentionally left untouched.
ALTER TABLE users DROP COLUMN IF EXISTS preferences_json;
