CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL DEFAULT '',
  name TEXT NOT NULL,
  avatar TEXT,
  is_verified BOOLEAN NOT NULL DEFAULT false,
  oauth_provider TEXT,
  oauth_id TEXT,
  reset_token TEXT,
  reset_expires TIMESTAMPTZ,
  profile_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  preferences_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  notifications_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  privacy_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  billing_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  security_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  support_tickets_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  deleted_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE users ADD COLUMN IF NOT EXISTS password_hash TEXT NOT NULL DEFAULT '';
ALTER TABLE users ADD COLUMN IF NOT EXISTS avatar TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS is_verified BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE users ADD COLUMN IF NOT EXISTS oauth_provider TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS oauth_id TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS reset_token TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS reset_expires TIMESTAMPTZ;
ALTER TABLE users ADD COLUMN IF NOT EXISTS profile_json JSONB NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE users ADD COLUMN IF NOT EXISTS preferences_json JSONB NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE users ADD COLUMN IF NOT EXISTS notifications_json JSONB NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE users ADD COLUMN IF NOT EXISTS privacy_json JSONB NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE users ADD COLUMN IF NOT EXISTS billing_json JSONB NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE users ADD COLUMN IF NOT EXISTS security_json JSONB NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE users ADD COLUMN IF NOT EXISTS support_tickets_json JSONB NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE users ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ;
ALTER TABLE users ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ NOT NULL DEFAULT now();
ALTER TABLE users ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT now();
CREATE UNIQUE INDEX IF NOT EXISTS users_oauth_identity_idx
  ON users (oauth_provider, oauth_id)
  WHERE oauth_provider IS NOT NULL AND oauth_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS refresh_tokens (
  token TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS friendships (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  friend_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, friend_id)
);
CREATE INDEX IF NOT EXISTS friendships_friend_idx ON friendships(friend_id);

CREATE TABLE IF NOT EXISTS friend_invites (
  token TEXT PRIMARY KEY,
  inviter_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  inviter_email TEXT NOT NULL,
  inviter_name TEXT NOT NULL,
  inviter_avatar TEXT,
  status TEXT NOT NULL DEFAULT 'pending',
  accepted_by TEXT REFERENCES users(id) ON DELETE SET NULL,
  accepted_at TIMESTAMPTZ,
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS friend_invites_inviter_idx ON friend_invites(inviter_id);

CREATE TABLE IF NOT EXISTS trips (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  note TEXT NOT NULL DEFAULT '',
  start_date DATE,
  end_date DATE,
  total_budget NUMERIC(12,2) NOT NULL DEFAULT 0,
  currency TEXT NOT NULL DEFAULT 'BYN',
  workspace_mode TEXT NOT NULL DEFAULT 'solo',
  settings_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  route_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  creation_state_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE trips ADD COLUMN IF NOT EXISTS description TEXT NOT NULL DEFAULT '';
ALTER TABLE trips ADD COLUMN IF NOT EXISTS note TEXT NOT NULL DEFAULT '';
ALTER TABLE trips ADD COLUMN IF NOT EXISTS start_date DATE;
ALTER TABLE trips ADD COLUMN IF NOT EXISTS end_date DATE;
ALTER TABLE trips ADD COLUMN IF NOT EXISTS total_budget NUMERIC(12,2) NOT NULL DEFAULT 0;
ALTER TABLE trips ADD COLUMN IF NOT EXISTS currency TEXT NOT NULL DEFAULT 'BYN';
ALTER TABLE trips ADD COLUMN IF NOT EXISTS workspace_mode TEXT NOT NULL DEFAULT 'solo';
ALTER TABLE trips ADD COLUMN IF NOT EXISTS settings_json JSONB NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE trips ADD COLUMN IF NOT EXISTS route_json JSONB NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE trips ADD COLUMN IF NOT EXISTS creation_state_json JSONB NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE trips ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ NOT NULL DEFAULT now();
ALTER TABLE trips ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT now();
CREATE INDEX IF NOT EXISTS trips_owner_idx ON trips(owner_id);

CREATE TABLE IF NOT EXISTS trip_members (
  trip_id TEXT NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role TEXT NOT NULL DEFAULT 'member',
  joined_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  preferences_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  status TEXT,
  location TEXT,
  PRIMARY KEY (trip_id, user_id)
);
CREATE INDEX IF NOT EXISTS trip_members_user_idx ON trip_members(user_id);

CREATE TABLE IF NOT EXISTS trip_invites (
  trip_id TEXT NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
  email TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'sent',
  sent_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (trip_id, email)
);

CREATE TABLE IF NOT EXISTS messages (
  id TEXT PRIMARY KEY,
  trip_id TEXT NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL,
  user_name TEXT NOT NULL,
  user_avatar TEXT,
  text TEXT NOT NULL DEFAULT '',
  type TEXT NOT NULL DEFAULT 'user',
  reply_to TEXT,
  reactions_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  poll_json JSONB,
  attachments_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  edited_at TIMESTAMPTZ,
  is_deleted BOOLEAN NOT NULL DEFAULT false,
  deleted_by TEXT
);
CREATE INDEX IF NOT EXISTS messages_trip_created_idx ON messages(trip_id, created_at DESC);

CREATE TABLE IF NOT EXISTS message_reads (
  trip_id TEXT NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  last_read_message_id TEXT,
  last_read_at TIMESTAMPTZ,
  PRIMARY KEY (trip_id, user_id)
);

CREATE TABLE IF NOT EXISTS tasks (
  id TEXT PRIMARY KEY,
  trip_id TEXT NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  assignee_id TEXT,
  assignee_name TEXT,
  created_by TEXT NOT NULL,
  completed BOOLEAN NOT NULL DEFAULT false,
  completed_at TIMESTAMPTZ,
  completed_by TEXT,
  position INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS tasks_trip_position_idx ON tasks(trip_id, position);

CREATE TABLE IF NOT EXISTS budget_categories (
  trip_id TEXT NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
  id TEXT NOT NULL,
  limit_amount NUMERIC(12,2) NOT NULL DEFAULT 0,
  spent_amount NUMERIC(12,2) NOT NULL DEFAULT 0,
  PRIMARY KEY (trip_id, id)
);

CREATE TABLE IF NOT EXISTS budget_expenses (
  id TEXT PRIMARY KEY,
  trip_id TEXT NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
  category_id TEXT NOT NULL DEFAULT 'other',
  title TEXT NOT NULL,
  paid_by TEXT NOT NULL,
  amount NUMERIC(12,2) NOT NULL,
  currency TEXT NOT NULL DEFAULT 'BYN',
  split_with TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS budget_expenses_trip_created_idx ON budget_expenses(trip_id, created_at DESC);

CREATE TABLE IF NOT EXISTS trip_bookings (
  id TEXT PRIMARY KEY,
  trip_id TEXT NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
  type TEXT NOT NULL,
  category TEXT NOT NULL,
  title TEXT NOT NULL,
  description TEXT,
  amount NUMERIC(12,2) NOT NULL DEFAULT 0,
  currency TEXT NOT NULL DEFAULT 'BYN',
  paid_by TEXT NOT NULL,
  split_with TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  status TEXT NOT NULL DEFAULT 'pending',
  details_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  transport_mode TEXT,
  offer_id TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS trip_bookings_trip_created_idx ON trip_bookings(trip_id, created_at DESC);

CREATE TABLE IF NOT EXISTS transport_offers_cache (
  id TEXT PRIMARY KEY,
  trip_id TEXT REFERENCES trips(id) ON DELETE CASCADE,
  payload_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS transport_offers_cache_trip_expires_idx ON transport_offers_cache(trip_id, expires_at DESC);

CREATE TABLE IF NOT EXISTS route_stops (
  id TEXT PRIMARY KEY,
  trip_id TEXT NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
  day INTEGER NOT NULL DEFAULT 1,
  time TEXT NOT NULL DEFAULT '',
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  lat NUMERIC(10,7) NOT NULL,
  lng NUMERIC(10,7) NOT NULL,
  image TEXT,
  tags_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  show_start BOOLEAN NOT NULL DEFAULT false,
  position INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS route_stops_trip_position_idx ON route_stops(trip_id, position);

CREATE TABLE IF NOT EXISTS route_legs (
  id TEXT PRIMARY KEY,
  trip_id TEXT NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
  from_stop_id TEXT NOT NULL,
  to_stop_id TEXT NOT NULL,
  mode TEXT NOT NULL,
  duration TEXT NOT NULL DEFAULT '',
  distance TEXT NOT NULL DEFAULT '',
  via TEXT,
  booked_booking_id TEXT,
  position INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS route_legs_trip_position_idx ON route_legs(trip_id, position);

CREATE TABLE IF NOT EXISTS calendar_events (
  id TEXT PRIMARY KEY,
  trip_id TEXT NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
  date DATE NOT NULL,
  type TEXT NOT NULL,
  title_key TEXT,
  title TEXT NOT NULL,
  tag_key TEXT,
  tag TEXT,
  lines_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  image TEXT,
  booking_id TEXT,
  position INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS calendar_events_trip_date_idx ON calendar_events(trip_id, date, position);

CREATE TABLE IF NOT EXISTS calendar_day_meta (
  trip_id TEXT NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
  date DATE NOT NULL,
  is_highlighted BOOLEAN NOT NULL DEFAULT false,
  empty_state TEXT,
  alesya_hint_json JSONB,
  PRIMARY KEY (trip_id, date)
);

CREATE TABLE IF NOT EXISTS trip_notes (
  id TEXT PRIMARY KEY,
  trip_id TEXT NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  preview TEXT NOT NULL DEFAULT '',
  intro TEXT NOT NULL DEFAULT '',
  todo_section TEXT NOT NULL DEFAULT '',
  places_section TEXT NOT NULL DEFAULT '',
  todos_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  places_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  alesya_blocks_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  show_alesya_bubble BOOLEAN NOT NULL DEFAULT false,
  active_editor_id TEXT,
  active_editor_color TEXT,
  created_by TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS trip_notes_trip_updated_idx ON trip_notes(trip_id, updated_at DESC);

CREATE TABLE IF NOT EXISTS location_catalog (
  id TEXT PRIMARY KEY,
  name_key TEXT NOT NULL,
  name TEXT NOT NULL,
  description_key TEXT NOT NULL,
  description TEXT NOT NULL,
  category TEXT NOT NULL,
  rating NUMERIC(3,2) NOT NULL DEFAULT 4.5,
  price_key TEXT,
  price TEXT NOT NULL DEFAULT '',
  duration_key TEXT,
  duration TEXT NOT NULL DEFAULT '',
  image TEXT NOT NULL DEFAULT '',
  lat NUMERIC(10,7) NOT NULL,
  lng NUMERIC(10,7) NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT true,
  city TEXT,
  region TEXT,
  source_category TEXT,
  entry_fee NUMERIC(10,2),
  working_hours TEXT,
  best_season TEXT,
  name_en TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE location_catalog ADD COLUMN IF NOT EXISTS price_key TEXT;
ALTER TABLE location_catalog ADD COLUMN IF NOT EXISTS duration_key TEXT;
ALTER TABLE location_catalog ADD COLUMN IF NOT EXISTS is_active BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE location_catalog ADD COLUMN IF NOT EXISTS city TEXT;
ALTER TABLE location_catalog ADD COLUMN IF NOT EXISTS region TEXT;
ALTER TABLE location_catalog ADD COLUMN IF NOT EXISTS source_category TEXT;
ALTER TABLE location_catalog ADD COLUMN IF NOT EXISTS entry_fee NUMERIC(10,2);
ALTER TABLE location_catalog ADD COLUMN IF NOT EXISTS working_hours TEXT;
ALTER TABLE location_catalog ADD COLUMN IF NOT EXISTS best_season TEXT;
ALTER TABLE location_catalog ADD COLUMN IF NOT EXISTS name_en TEXT;
CREATE INDEX IF NOT EXISTS location_catalog_active_category_idx ON location_catalog(is_active, category);

CREATE TABLE IF NOT EXISTS trip_location_selections (
  trip_id TEXT NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
  catalog_location_id TEXT NOT NULL,
  added_by TEXT,
  lat NUMERIC(10,7) NOT NULL,
  lng NUMERIC(10,7) NOT NULL,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  estimated_time TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (trip_id, catalog_location_id)
);

CREATE TABLE IF NOT EXISTS knowledge_chunks (
  id TEXT PRIMARY KEY,
  source TEXT NOT NULL,
  source_id TEXT,
  title TEXT NOT NULL,
  content TEXT NOT NULL,
  content_hash TEXT NOT NULL,
  embedding_json JSONB,
  metadata_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  search_vector TSVECTOR,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE OR REPLACE FUNCTION vandrouka_knowledge_chunks_tsvector()
RETURNS TRIGGER AS $$
BEGIN
  NEW.search_vector :=
    setweight(to_tsvector('russian', coalesce(NEW.title, '')), 'A') ||
    setweight(to_tsvector('russian', coalesce(NEW.content, '')), 'B') ||
    setweight(to_tsvector('simple', coalesce(NEW.title, '') || ' ' || coalesce(NEW.content, '')), 'C');
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS knowledge_chunks_tsvector_trigger ON knowledge_chunks;
CREATE TRIGGER knowledge_chunks_tsvector_trigger
BEFORE INSERT OR UPDATE OF title, content ON knowledge_chunks
FOR EACH ROW EXECUTE FUNCTION vandrouka_knowledge_chunks_tsvector();

UPDATE knowledge_chunks
SET search_vector =
  setweight(to_tsvector('russian', coalesce(title, '')), 'A') ||
  setweight(to_tsvector('russian', coalesce(content, '')), 'B') ||
  setweight(to_tsvector('simple', coalesce(title, '') || ' ' || coalesce(content, '')), 'C')
WHERE search_vector IS NULL;

CREATE INDEX IF NOT EXISTS knowledge_chunks_search_idx ON knowledge_chunks USING GIN(search_vector);
CREATE INDEX IF NOT EXISTS knowledge_chunks_source_idx ON knowledge_chunks(source, source_id);
