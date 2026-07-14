import nextEnv from "@next/env";
import { Pool } from "pg";

nextEnv.loadEnvConfig(process.cwd());

async function main() {
  if (process.env.NODE_ENV !== "production") {
    throw new Error("payload:prepare-production may run only with NODE_ENV=production");
  }
  const connectionString = process.env.DATABASE_URL?.trim();
  if (!connectionString) throw new Error("DATABASE_URL is required");

  const pool = new Pool({ connectionString });
  try {
    const exists = await pool.query<{ table_name: string | null }>(
      "SELECT to_regclass('cms.payload_migrations')::text AS table_name",
    );
    if (!exists.rows[0]?.table_name) {
      console.log("Payload migration table is absent; fresh migrations will create it.");
      return;
    }
    const removed = await pool.query(
      "DELETE FROM cms.payload_migrations WHERE name='dev' AND batch=-1 RETURNING id",
    );
    console.log(`Removed ${removed.rowCount ?? 0} Payload dev-push marker(s); business data was not changed.`);
  } finally {
    await pool.end();
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
