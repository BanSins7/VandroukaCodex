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

/**
 * Migration 095 fills translations for the 2365 places of the production
 * catalog and refuses to run against anything else. A new installation has no
 * such snapshot (the bundled catalog already carries its translations), so
 * there the migration is recorded without running.
 */
const CATALOG_SNAPSHOT_MIGRATION = { id: "095_catalog_translations_001_2365", places: 2365 };

async function isCatalogSnapshotMissing(client: DbClient): Promise<boolean> {
  const result = await client.query<{ places: number }>("SELECT count(*)::int AS places FROM location_catalog");
  const places = result.rows[0]?.places ?? 0;
  const production = (process.env.APP_ENV || process.env.NODE_ENV) === "production";
  return production ? places === 0 : places < CATALOG_SNAPSHOT_MIGRATION.places;
}

function migrationFiles(): string[] {
  return fs
    .readdirSync(migrationsDir)
    .filter((f) => f.endsWith(".sql"))
    .sort();
}

/** Migrations shipped with this build that the database has not recorded yet. */
export async function pendingMigrations(): Promise<string[]> {
  const table = await pool.query<{ exists: boolean }>(
    "SELECT to_regclass('schema_migrations') IS NOT NULL AS exists"
  );
  const ids = migrationFiles().map((file) => file.replace(/\.sql$/, ""));
  if (!table.rows[0]?.exists) return ids;
  const applied = await pool.query<{ id: string }>("SELECT id FROM schema_migrations");
  const appliedIds = new Set(applied.rows.map((row) => row.id));
  return ids.filter((id) => !appliedIds.has(id));
}

/** The web process never migrates; it starts serving once the schema matches the build. */
export async function waitForSchema(): Promise<void> {
  for (let attempt = 0; ; attempt += 1) {
    const pending = await pendingMigrations();
    if (pending.length === 0) return;
    if (attempt % 30 === 0) {
      console.log(`[db] waiting for ${pending.length} migration(s), next: ${pending[0]}`);
    }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
}

async function applyMigration(client: DbClient, file: string): Promise<void> {
  const id = file.replace(/\.sql$/, "");
  const applied = await client.query("SELECT 1 FROM schema_migrations WHERE id = $1", [id]);
  if ((applied.rowCount ?? 0) > 0) return;

  if (id === CATALOG_SNAPSHOT_MIGRATION.id && (await isCatalogSnapshotMissing(client))) {
    await client.query("INSERT INTO schema_migrations (id) VALUES ($1)", [id]);
    console.log(`[db] ${file} recorded without running: the catalog snapshot it translates is not here`);
    return;
  }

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

    const files = migrationFiles();

    // Migration 024 uses uuid_generate_v4(), which a new database does not have.
    const socialSchema = await client.query("SELECT 1 FROM schema_migrations WHERE id = $1", [
      "024_trip_social_schema_compat",
    ]);
    if ((socialSchema.rowCount ?? 0) === 0) {
      await client.query('CREATE EXTENSION IF NOT EXISTS "uuid-ossp"');
    }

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
