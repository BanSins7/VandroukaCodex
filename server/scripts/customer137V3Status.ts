import "../src/env.js";
import { pool } from "../src/db.js";

const RELEASE_MARKER = "data_customer137_v3_2026_09_20";

async function main() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      id TEXT PRIMARY KEY,
      applied_at TIMESTAMPTZ NOT NULL DEFAULT now()
    )
  `);

  const result = await pool.query(
    "SELECT applied_at FROM schema_migrations WHERE id=$1",
    [RELEASE_MARKER]
  );

  if ((result.rowCount ?? 0) > 0) {
    console.log(`[customer137-v3] APPLIED at ${result.rows[0]?.applied_at ?? "unknown"}`);
    process.exitCode = 0;
  } else {
    console.log("[customer137-v3] NOT_APPLIED");
    process.exitCode = 20;
  }
}

main()
  .catch((error) => {
    console.error("[customer137-v3] status check failed", error);
    process.exitCode = 2;
  })
  .finally(async () => {
    await pool.end().catch(() => undefined);
  });
