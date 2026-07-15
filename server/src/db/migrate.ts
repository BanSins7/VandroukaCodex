import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { pool } from "./pool.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const migrationsDir = path.resolve(__dirname, "..", "..", "migrations");
const productionCompatibilityMigrations = [
  "022_email_verification_schema_compat.sql",
  "023_user_profile_schema_compat.sql",
  "024_trip_social_schema_compat.sql",
  "025_trip_workspace_schema_compat.sql",
  "026_uuid_production_baseline.sql",
  "027_calendar_event_id_compat.sql",
] as const;

async function applyMigration(file: string): Promise<void> {
  const id = file.replace(/\.sql$/, "");
  const applied = await pool.query("SELECT 1 FROM schema_migrations WHERE id = $1", [id]);
  if (applied.rowCount && applied.rowCount > 0) return;

  const sql = fs.readFileSync(path.join(migrationsDir, file), "utf8");
  console.log(`[db] applying migration ${file}`);
  await pool.query("BEGIN");
  try {
    await pool.query(sql);
    await pool.query("INSERT INTO schema_migrations (id) VALUES ($1)", [id]);
    await pool.query("COMMIT");
  } catch (err) {
    await pool.query("ROLLBACK");
    throw err;
  }
}

export async function runMigrations(): Promise<void> {
  await pool.query(`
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
  const usersTable = await pool.query<{ exists: boolean }>(
    "SELECT to_regclass('users') IS NOT NULL AS exists"
  );
  if (usersTable.rows[0]?.exists) {
    for (const compatibilityMigration of productionCompatibilityMigrations) {
      if (files.includes(compatibilityMigration)) {
        await applyMigration(compatibilityMigration);
      }
    }

    const usersIdType = await pool.query<{ data_type: string }>(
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
      await pool.query(
        `INSERT INTO schema_migrations (id)
         SELECT unnest($1::text[])
         ON CONFLICT (id) DO NOTHING`,
        [legacyUuidBaselineIds]
      );
      console.log("[db] UUID production schema baselined through migration 021");
    }
  }

  for (const file of files) {
    await applyMigration(file);
  }
}
