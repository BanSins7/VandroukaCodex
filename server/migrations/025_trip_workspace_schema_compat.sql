CREATE TABLE IF NOT EXISTS messages (
  id UUID PRIMARY KEY,
  trip_id UUID NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL,
  user_name TEXT NOT NULL,
  user_avatar TEXT,
  text TEXT NOT NULL DEFAULT '',
  type TEXT NOT NULL DEFAULT 'user',
  reply_to UUID REFERENCES messages(id) ON DELETE SET NULL,
  reactions_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  poll_json JSONB,
  attachments_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  edited_at TIMESTAMPTZ,
  is_deleted BOOLEAN NOT NULL DEFAULT false,
  deleted_by UUID REFERENCES users(id) ON DELETE SET NULL
);
CREATE INDEX IF NOT EXISTS messages_trip_created_idx ON messages(trip_id, created_at DESC);

CREATE TABLE IF NOT EXISTS message_reads (
  trip_id UUID NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  last_read_message_id UUID REFERENCES messages(id) ON DELETE SET NULL,
  last_read_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (trip_id, user_id)
);

CREATE TABLE IF NOT EXISTS route_stops (
  id UUID PRIMARY KEY,
  trip_id UUID NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
  day INTEGER NOT NULL,
  time TEXT NOT NULL,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  lat NUMERIC(10, 7) NOT NULL,
  lng NUMERIC(10, 7) NOT NULL,
  image TEXT,
  tags_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  show_start BOOLEAN NOT NULL DEFAULT false,
  position INTEGER NOT NULL DEFAULT 0,
  stop_type TEXT NOT NULL DEFAULT 'attraction',
  place_id TEXT,
  city TEXT,
  region TEXT,
  source TEXT NOT NULL DEFAULT 'site-places',
  requires_user_choice BOOLEAN NOT NULL DEFAULT false,
  action_url TEXT,
  cost_json JSONB,
  estimated_duration_minutes INTEGER
);
CREATE INDEX IF NOT EXISTS route_stops_trip_type_idx ON route_stops(trip_id, stop_type, position);

CREATE TABLE IF NOT EXISTS route_legs (
  id UUID PRIMARY KEY,
  trip_id UUID NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
  from_stop_id UUID NOT NULL REFERENCES route_stops(id) ON DELETE CASCADE,
  to_stop_id UUID NOT NULL REFERENCES route_stops(id) ON DELETE CASCADE,
  mode TEXT NOT NULL,
  duration TEXT NOT NULL,
  distance TEXT NOT NULL,
  via TEXT,
  booked_booking_id UUID,
  position INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS budget_categories (
  trip_id UUID NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
  id TEXT NOT NULL,
  limit_amount NUMERIC(12, 2) NOT NULL DEFAULT 0,
  spent_amount NUMERIC(12, 2) NOT NULL DEFAULT 0,
  PRIMARY KEY (trip_id, id)
);

CREATE TABLE IF NOT EXISTS budget_expenses (
  id TEXT PRIMARY KEY,
  trip_id UUID NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
  category_id TEXT NOT NULL DEFAULT 'other',
  title TEXT NOT NULL,
  paid_by UUID NOT NULL REFERENCES users(id),
  amount NUMERIC(12, 2) NOT NULL,
  currency TEXT NOT NULL DEFAULT 'BYN',
  split_with UUID[] NOT NULL DEFAULT ARRAY[]::UUID[],
  booking_id UUID,
  estimated BOOLEAN NOT NULL DEFAULT false,
  source TEXT,
  day INTEGER,
  item_type TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS budget_expenses_trip_created_idx ON budget_expenses(trip_id, created_at DESC);
CREATE INDEX IF NOT EXISTS budget_expenses_trip_item_type_idx ON budget_expenses(trip_id, item_type);

CREATE TABLE IF NOT EXISTS trip_bookings (
  id UUID PRIMARY KEY,
  trip_id UUID NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
  type TEXT NOT NULL,
  category TEXT NOT NULL,
  title TEXT NOT NULL,
  description TEXT,
  amount NUMERIC(12, 2) NOT NULL DEFAULT 0,
  currency TEXT NOT NULL DEFAULT 'BYN',
  paid_by UUID NOT NULL REFERENCES users(id),
  split_with UUID[] NOT NULL DEFAULT ARRAY[]::UUID[],
  status TEXT NOT NULL DEFAULT 'pending',
  details_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  transport_mode TEXT,
  offer_id TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS trip_bookings_trip_created_idx ON trip_bookings(trip_id, created_at DESC);

CREATE TABLE IF NOT EXISTS calendar_events (
  id UUID PRIMARY KEY,
  trip_id UUID NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
  date DATE NOT NULL,
  type TEXT NOT NULL,
  title_key TEXT,
  title TEXT NOT NULL,
  tag_key TEXT,
  tag TEXT,
  lines_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  image TEXT,
  booking_id UUID,
  position INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS calendar_day_meta (
  trip_id UUID NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
  date DATE NOT NULL,
  is_highlighted BOOLEAN NOT NULL DEFAULT false,
  empty_state TEXT,
  alesya_hint_json JSONB,
  PRIMARY KEY (trip_id, date)
);

CREATE TABLE IF NOT EXISTS trip_location_selections (
  trip_id UUID NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
  catalog_location_id TEXT NOT NULL REFERENCES location_catalog(id),
  added_by UUID REFERENCES users(id),
  lat NUMERIC(10, 7),
  lng NUMERIC(10, 7),
  name TEXT,
  description TEXT NOT NULL DEFAULT '',
  estimated_time TEXT,
  position INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (trip_id, catalog_location_id)
);

CREATE TABLE IF NOT EXISTS transport_offers_cache (
  id UUID PRIMARY KEY,
  trip_id UUID REFERENCES trips(id) ON DELETE CASCADE,
  payload_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS transport_offers_cache_trip_expires_idx
  ON transport_offers_cache(trip_id, expires_at DESC);
