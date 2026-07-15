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
] as const;

const legacyUuidBaselineMigrations = [
  "001_initial.sql",
  "002_trip_creation_state.sql",
  "003_rag_knowledge.sql",
  "004_location_catalog_attractions.sql",
  "005_news_and_social.sql",
  "006_profile_onboarding.sql",
  "007_legacy_schema_compat.sql",
  "008_catalog_trgm.sql",
  "009_production_schema_repair.sql",
  "010_location_catalog_photos.sql",
  "011_ai_guide_user.sql",
  "012_users_missing_columns.sql",
  "013_escort_requests_and_email_verification.sql",
  "014_location_catalog_names.sql",
  "015_email_verification_codes.sql",
  "015_knowledge_metadata_index.sql",
  "016_route_stop_budget_metadata.sql",
  "017_trip_location_selections_position.sql",
  "018_drop_user_preferences.sql",
  "019_email_verification_challenges.sql",
  "020_admin_audit_log.sql",
  "021_admin_legacy_tasks_compat.sql",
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
      await pool.query(
        `INSERT INTO schema_migrations (id)
         SELECT unnest($1::text[])
         ON CONFLICT (id) DO NOTHING`,
        [legacyUuidBaselineMigrations.map((file) => file.replace(/\.sql$/, ""))]
      );
      console.log("[db] UUID production schema baselined through migration 021");
    }
  }

  for (const file of files) {
    await applyMigration(file);
  }
}
