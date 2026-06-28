-- Alesya group-chat messages require a valid users row (FK on production).
INSERT INTO users (id, email, name, password_hash, is_verified, created_at, updated_at)
VALUES (
  'a1e50000-0000-4000-8000-000000000001',
  'alesya@internal.vandrouka',
  'Алеся',
  '$2a$10$placeholder.hash.replaced.on.startup',
  true,
  now(),
  now()
)
ON CONFLICT (id) DO UPDATE SET
  name = EXCLUDED.name,
  is_verified = true,
  updated_at = now();
