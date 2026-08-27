import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { pool, type DbClient } from "./pool.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const migrationsDir = path.resolve(__dirname, "..", "..", "migrations");
const MIGRATION_LOCK_KEY = "vandrouka_schema_migrations";
const productionCompatibilityMigrations = [
  "022_email_verification_schema_compat.sql",
  "023_user_profile_schema_compat.sql",
  "024_trip_social_schema_compat.sql",
  "025_trip_workspace_schema_compat.sql",
  "026_uuid_production_baseline.sql",
  "027_calendar_event_id_compat.sql",
] as const;

async function applyMigration(client: DbClient, file: string): Promise<void> {
  const id = file.replace(/\.sql$/, "");
  const applied = await client.query("SELECT 1 FROM schema_migrations WHERE id = $1", [id]);
  if ((applied.rowCount ?? 0) > 0) return;

  const sql = fs.readFileSync(path.join(migrationsDir, file), "utf8");
  console.log(`[db] applying migration ${file}`);
  await client.query("BEGIN");
  try {
    await client.query(sql);
    await client.query("INSERT INTO schema_migrations (id) VALUES ($1)", [id]);
    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw err;
  }
}

export async function runMigrations(): Promise<void> {
  const client = await pool.connect();
  let lockHeld = false;
  try {
    await client.query("SELECT pg_advisory_lock(hashtext($1))", [MIGRATION_LOCK_KEY]);
    lockHeld = true;

    await client.query(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        id TEXT PRIMARY KEY,
        applied_at TIMESTAMPTZ NOT NULL DEFAULT now()
      )
    `);

    const files = fs
      .readdirSync(migrationsDir)
      .filter((f) => f.endsWith(".sql"))
      .sort();

    // Production predates schema_migrations and has UUID user IDs. Its legacy
    // 001 migration cannot be replayed before compatibility repairs because the
    // old TEXT foreign keys conflict with the live UUID tables. Apply the
    // append-only auth repair first only when a users table already exists.
    const usersTable = await client.query<{ exists: boolean }>(
      "SELECT to_regclass('users') IS NOT NULL AS exists"
    );
    if (usersTable.rows[0]?.exists) {
      for (const compatibilityMigration of productionCompatibilityMigrations) {
        if (files.includes(compatibilityMigration)) {
          await applyMigration(client, compatibilityMigration);
        }
      }

      const usersIdType = await client.query<{ data_type: string }>(
        `SELECT data_type
         FROM information_schema.columns
         WHERE table_schema = current_schema()
           AND table_name = 'users'
           AND column_name = 'id'`
      );
      if (usersIdType.rows[0]?.data_type === "uuid") {
        const legacyUuidBaselineIds = files
          .filter((file) => {
            const sequence = Number.parseInt(file.slice(0, 3), 10);
            return Number.isFinite(sequence) && sequence <= 21;
          })
          .map((file) => file.replace(/\.sql$/, ""));
        if (legacyUuidBaselineIds.length > 0) {
          await client.query(
            `INSERT INTO schema_migrations (id)
             SELECT unnest($1::text[])
             ON CONFLICT (id) DO NOTHING`,
            [legacyUuidBaselineIds]
          );
        }
        console.log("[db] UUID production schema baselined through migration 021");
      }
    }

    for (const file of files) {
      await applyMigration(client, file);
    }
  } finally {
    if (lockHeld) {
      await client.query("SELECT pg_advisory_unlock(hashtext($1))", [MIGRATION_LOCK_KEY]).catch(() => undefined);
    }
    client.release();
  }
}
