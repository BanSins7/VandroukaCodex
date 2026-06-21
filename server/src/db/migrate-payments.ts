/**
 * Миграция для платёжной системы bePaid.
 * Добавляет:
 * - Таблицу payment_orders для отслеживания платежей
 * - Колонку payment_status в таблицу bookings
 *
 * Запуск: npm run db:migrate-payments
 */

import { pool } from "./pool";
import dotenv from "dotenv";

dotenv.config();

const MIGRATION = `
-- ── Payment orders (bePaid) ───────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS payment_orders (
  order_id   VARCHAR(255) PRIMARY KEY,
  user_id    UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind       VARCHAR(50) NOT NULL,
  plan_tier  VARCHAR(50),
  booking_id UUID,
  amount     DECIMAL(10,2) NOT NULL,
  status     VARCHAR(50) NOT NULL DEFAULT 'pending',
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  CONSTRAINT payment_orders_kind_check CHECK (kind IN ('subscription', 'booking')),
  CONSTRAINT payment_orders_status_check CHECK (status IN ('pending', 'paid', 'failed', 'expired'))
);

CREATE INDEX IF NOT EXISTS idx_payment_orders_user ON payment_orders(user_id);
CREATE INDEX IF NOT EXISTS idx_payment_orders_status ON payment_orders(status);

DO $$ BEGIN
  CREATE TRIGGER trg_payment_orders_updated_at
    BEFORE UPDATE ON payment_orders
    FOR EACH ROW EXECUTE FUNCTION update_updated_at();
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- ── Add payment_status to bookings ────────────────────────────────────────────
ALTER TABLE bookings
  ADD COLUMN IF NOT EXISTS payment_status VARCHAR(50) DEFAULT 'unpaid';

CREATE INDEX IF NOT EXISTS idx_bookings_payment_status ON bookings(payment_status);
`;

async function migratePayments() {
  console.log("[migrate-payments] Running payment migrations...");
  const client = await pool.connect();
  try {
    await client.query(MIGRATION);
    console.log("[migrate-payments] ✅ Done");
    console.log("[migrate-payments] Added:");
    console.log("  - table: payment_orders");
    console.log("  - bookings.payment_status");
  } catch (err) {
    console.error("[migrate-payments] ❌ Error:", err);
    process.exit(1);
  } finally {
    client.release();
    await pool.end();
  }
}

migratePayments();
