/**
 * Миграция для поддержки Payload Admin Panel.
 * Добавляет:
 * - Колонки is_banned, ban_reason, subscription_tier в таблицу users
 * - Новую таблицу subscriptions
 *
 * Запуск: npm run db:migrate-admin
 */

import { pool } from "./pool";
import dotenv from "dotenv";

dotenv.config();

const MIGRATION = `
-- ── Расширение таблицы users для админки ─────────────────────────────────────
ALTER TABLE users
  ADD COLUMN IF NOT EXISTS is_banned        BOOLEAN DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS ban_reason       TEXT,
  ADD COLUMN IF NOT EXISTS subscription_tier VARCHAR(50) DEFAULT 'FREE';

CREATE INDEX IF NOT EXISTS idx_users_subscription_tier ON users(subscription_tier);
CREATE INDEX IF NOT EXISTS idx_users_is_banned ON users(is_banned);

-- ── Таблица подписок ──────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS subscriptions (
  id             UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id        UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  tier           VARCHAR(50) NOT NULL DEFAULT 'FREE',
  status         VARCHAR(50) NOT NULL DEFAULT 'active',
  start_date     DATE NOT NULL DEFAULT CURRENT_DATE,
  end_date       DATE,
  auto_renew     BOOLEAN DEFAULT FALSE,
  payment_method VARCHAR(50),
  amount_paid    DECIMAL(10,2) DEFAULT 0,
  notes          TEXT,
  created_at     TIMESTAMPTZ DEFAULT NOW(),
  updated_at     TIMESTAMPTZ DEFAULT NOW(),
  CONSTRAINT subscriptions_tier_check
    CHECK (tier IN ('FREE', 'PAID', 'ESCORT')),
  CONSTRAINT subscriptions_status_check
    CHECK (status IN ('active', 'cancelled', 'expired', 'paused', 'trial'))
);

CREATE INDEX IF NOT EXISTS idx_subscriptions_user ON subscriptions(user_id);
CREATE INDEX IF NOT EXISTS idx_subscriptions_tier ON subscriptions(tier);
CREATE INDEX IF NOT EXISTS idx_subscriptions_status ON subscriptions(status);

-- Триггер updated_at для subscriptions
DO $$ BEGIN
  CREATE TRIGGER trg_subscriptions_updated_at
    BEFORE UPDATE ON subscriptions
    FOR EACH ROW EXECUTE FUNCTION update_updated_at();
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- ── Добавляем is_deleted в group_messages для мягкого удаления ────────────────
ALTER TABLE group_messages
  ADD COLUMN IF NOT EXISTS is_deleted BOOLEAN DEFAULT FALSE;

CREATE INDEX IF NOT EXISTS idx_group_messages_deleted ON group_messages(is_deleted);

-- ── Добавляем is_flagged в trips для модерации ────────────────────────────────
ALTER TABLE trips
  ADD COLUMN IF NOT EXISTS is_flagged  BOOLEAN DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS flag_reason TEXT;

CREATE INDEX IF NOT EXISTS idx_trips_flagged ON trips(is_flagged);
`;

async function migrateAdmin() {
  console.log("[migrate-admin] Running admin migrations...");
  const client = await pool.connect();
  try {
    await client.query(MIGRATION);
    console.log("[migrate-admin] ✅ Done");
    console.log("[migrate-admin] Added:");
    console.log("  - users.is_banned, users.ban_reason, users.subscription_tier");
    console.log("  - table: subscriptions");
    console.log("  - group_messages.is_deleted");
    console.log("  - trips.is_flagged, trips.flag_reason");
  } catch (err) {
    console.error("[migrate-admin] ❌ Error:", err);
    process.exit(1);
  } finally {
    client.release();
    await pool.end();
  }
}

migrateAdmin();
