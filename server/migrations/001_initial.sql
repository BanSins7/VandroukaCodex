-- Trip Workspace PostgreSQL schema

CREATE TABLE IF NOT EXISTS schema_migrations (
  id TEXT PRIMARY KEY,
  applied_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  name TEXT NOT NULL,
  avatar TEXT,
  is_verified BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS refresh_tokens (
  token TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at TIMESTAMPTZ NOT NULL
);

CREATE TABLE IF NOT EXISTS trips (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  note TEXT NOT NULL DEFAULT '',
  start_date DATE,
  end_date DATE,
  total_budget NUMERIC(12, 2) NOT NULL DEFAULT 0,
  currency TEXT NOT NULL DEFAULT 'USD',
  workspace_mode TEXT NOT NULL DEFAULT 'solo' CHECK (workspace_mode IN ('solo', 'group')),
  settings_json JSONB NOT NULL DEFAULT '{}',
  route_json JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS trip_members (
  trip_id TEXT NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role TEXT NOT NULL DEFAULT 'member',
  joined_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  preferences_json JSONB,
  status TEXT,
  location TEXT,
  PRIMARY KEY (trip_id, user_id)
);

CREATE TABLE IF NOT EXISTS trip_invites (
  trip_id TEXT NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
  email TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  sent_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (trip_id, email)
);

CREATE TABLE IF NOT EXISTS trip_bookings (
  id TEXT PRIMARY KEY,
  trip_id TEXT NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
  type TEXT NOT NULL CHECK (type IN ('ticket', 'hotel', 'transfer', 'activity', 'food', 'other')),
  category TEXT NOT NULL,
  title TEXT NOT NULL,
  description TEXT,
  amount NUMERIC(12, 2) NOT NULL,
  currency TEXT NOT NULL,
  paid_by TEXT NOT NULL REFERENCES users(id),
  split_with TEXT[] NOT NULL DEFAULT '{}',
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'confirmed', 'cancelled')),
  details_json JSONB NOT NULL DEFAULT '{}',
  transport_mode TEXT,
  offer_id TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS messages (
  id TEXT PRIMARY KEY,
  trip_id TEXT NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL,
  user_name TEXT NOT NULL,
  user_avatar TEXT,
  text TEXT NOT NULL,
  type TEXT NOT NULL DEFAULT 'user' CHECK (type IN ('user', 'system', 'poll', 'ai')),
  reply_to TEXT REFERENCES messages(id) ON DELETE SET NULL,
  reactions_json JSONB NOT NULL DEFAULT '[]',
  poll_json JSONB,
  attachments_json JSONB NOT NULL DEFAULT '[]',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  edited_at TIMESTAMPTZ,
  is_deleted BOOLEAN NOT NULL DEFAULT false,
  deleted_by TEXT REFERENCES users(id)
);

CREATE INDEX IF NOT EXISTS messages_trip_created_idx
  ON messages (trip_id, created_at DESC)
  WHERE NOT is_deleted;

CREATE TABLE IF NOT EXISTS message_reads (
  trip_id TEXT NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  last_read_message_id TEXT REFERENCES messages(id),
  last_read_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (trip_id, user_id)
);

CREATE TABLE IF NOT EXISTS route_stops (
  id TEXT PRIMARY KEY,
  trip_id TEXT NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
  day INT NOT NULL,
  time TEXT NOT NULL,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  lat NUMERIC(10, 7) NOT NULL,
  lng NUMERIC(10, 7) NOT NULL,
  image TEXT,
  tags_json JSONB NOT NULL DEFAULT '[]',
  show_start BOOLEAN NOT NULL DEFAULT false,
  position INT NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS route_legs (
  id TEXT PRIMARY KEY,
  trip_id TEXT NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
  from_stop_id TEXT NOT NULL REFERENCES route_stops(id) ON DELETE CASCADE,
  to_stop_id TEXT NOT NULL REFERENCES route_stops(id) ON DELETE CASCADE,
  mode TEXT NOT NULL CHECK (mode IN ('drive', 'bus', 'train', 'flight', 'walk')),
  duration TEXT NOT NULL,
  distance TEXT NOT NULL,
  via TEXT,
  booked_booking_id TEXT REFERENCES trip_bookings(id) ON DELETE SET NULL,
  position INT NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS budget_categories (
  trip_id TEXT NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
  id TEXT NOT NULL,
  limit_amount NUMERIC(12, 2) NOT NULL DEFAULT 0,
  spent_amount NUMERIC(12, 2) NOT NULL DEFAULT 0,
  PRIMARY KEY (trip_id, id)
);

CREATE TABLE IF NOT EXISTS budget_expenses (
  id TEXT PRIMARY KEY,
  trip_id TEXT NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
  category_id TEXT NOT NULL,
  title TEXT NOT NULL,
  amount NUMERIC(12, 2) NOT NULL,
  currency TEXT NOT NULL,
  paid_by TEXT NOT NULL REFERENCES users(id),
  split_with TEXT[] NOT NULL DEFAULT '{}',
  booking_id TEXT REFERENCES trip_bookings(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS calendar_events (
  id TEXT PRIMARY KEY,
  trip_id TEXT NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
  date DATE NOT NULL,
  type TEXT NOT NULL CHECK (type IN ('flight', 'hotel', 'activity')),
  title_key TEXT,
  title TEXT NOT NULL,
  tag_key TEXT,
  tag TEXT,
  lines_json JSONB NOT NULL DEFAULT '[]',
  image TEXT,
  booking_id TEXT REFERENCES trip_bookings(id) ON DELETE SET NULL,
  position INT NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS calendar_day_meta (
  trip_id TEXT NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
  date DATE NOT NULL,
  is_highlighted BOOLEAN NOT NULL DEFAULT false,
  empty_state TEXT CHECK (empty_state IN ('noPlans', 'add')),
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
  todos_json JSONB NOT NULL DEFAULT '[]',
  places_json JSONB NOT NULL DEFAULT '[]',
  alesya_blocks_json JSONB NOT NULL DEFAULT '[]',
  show_alesya_bubble BOOLEAN NOT NULL DEFAULT false,
  active_editor_id TEXT REFERENCES users(id),
  active_editor_color TEXT,
  created_by TEXT NOT NULL REFERENCES users(id),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS location_catalog (
  id TEXT PRIMARY KEY,
  name_key TEXT NOT NULL,
  name TEXT NOT NULL,
  description_key TEXT NOT NULL,
  description TEXT NOT NULL,
  category TEXT NOT NULL,
  rating NUMERIC(2, 1) NOT NULL,
  price_key TEXT,
  price TEXT NOT NULL,
  duration_key TEXT,
  duration TEXT NOT NULL,
  image TEXT NOT NULL,
  lat NUMERIC(10, 7) NOT NULL,
  lng NUMERIC(10, 7) NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT true
);

CREATE TABLE IF NOT EXISTS trip_location_selections (
  trip_id TEXT NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
  catalog_location_id TEXT NOT NULL REFERENCES location_catalog(id),
  added_by TEXT NOT NULL REFERENCES users(id),
  lat NUMERIC(10, 7) NOT NULL,
  lng NUMERIC(10, 7) NOT NULL,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  estimated_time TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (trip_id, catalog_location_id)
);

CREATE TABLE IF NOT EXISTS transport_offers_cache (
  id TEXT PRIMARY KEY,
  trip_id TEXT REFERENCES trips(id) ON DELETE CASCADE,
  payload_json JSONB NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL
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
  position INT NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS tasks_trip_idx ON tasks (trip_id, position, created_at);
