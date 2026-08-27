import fs from "node:fs";
import path from "node:path";
import pg from "pg";
import dotenv from "dotenv";

const { Pool } = pg;

function arg(name, fallback = undefined) {
  const prefix = `--${name}=`;
  const found = process.argv.find((value) => value.startsWith(prefix));
  return found ? found.slice(prefix.length) : fallback;
}

function loadEnv() {
  const explicit = arg("env-file");
  const mode = process.env.APP_ENV || process.env.NODE_ENV || "development";
  const candidate = explicit || (mode === "production" ? ".env.production" : ".env.local");
  const envPath = path.resolve(process.cwd(), candidate);
  if (fs.existsSync(envPath)) dotenv.config({ path: envPath, override: false });
  else dotenv.config({ override: false });
}

loadEnv();

if (process.env.QA_LOAD_CONFIRM !== "YES") {
  throw new Error("Refusing cleanup. Set QA_LOAD_CONFIRM=YES.");
}
const mode = process.env.APP_ENV || process.env.NODE_ENV || "development";
if (mode === "production" && process.env.QA_LOAD_ALLOW_PROD !== "YES") {
  throw new Error("Production mode detected. Refusing cleanup unless QA_LOAD_ALLOW_PROD=YES is explicitly set.");
}

const filePath = path.resolve(process.cwd(), arg("file", "../qa/load/auth-users.multi.local.json"));
const users = JSON.parse(fs.readFileSync(filePath, "utf8").replace(/^\uFEFF/, ""));
if (!Array.isArray(users) || !users.length) throw new Error("[qa-load] invalid/empty fixture");

for (const user of users) {
  if (
    typeof user.userId !== "string" ||
    typeof user.tripId !== "string" ||
    typeof user.email !== "string" ||
    !user.email.endsWith("@loadtest.invalid") ||
    !String(user.runId || "").startsWith("qa500-")
  ) {
    throw new Error("[qa-load] safety check failed: fixture does not look like a QA load fixture");
  }
}

const userIds = [...new Set(users.map((u) => u.userId))];
const tripIds = [...new Set(users.map((u) => u.tripId))];

const databaseUrl = process.env.DATABASE_URL?.trim();
if (!databaseUrl) throw new Error("[qa-load] DATABASE_URL is required");

const pool = new Pool({ connectionString: databaseUrl, max: 3 });
const client = await pool.connect();
try {
  await client.query("BEGIN");

  const tripResult = await client.query(
    `DELETE FROM trips
     WHERE id::text = ANY($1::text[])
       AND name LIKE 'QA LOAD qa500-%'`,
    [tripIds]
  );

  await client.query("DELETE FROM refresh_tokens WHERE user_id::text = ANY($1::text[])", [userIds]);

  const userResult = await client.query(
    `DELETE FROM users
     WHERE id::text = ANY($1::text[])
       AND email LIKE '%@loadtest.invalid'`,
    [userIds]
  );

  await client.query("COMMIT");
  console.log(`[qa-load] deleted trips=${tripResult.rowCount ?? 0}, users=${userResult.rowCount ?? 0}`);
  console.log("[qa-load] DB cleanup complete.");
} catch (error) {
  await client.query("ROLLBACK").catch(() => {});
  throw error;
} finally {
  client.release();
  await pool.end();
}

try {
  fs.unlinkSync(filePath);
  console.log(`[qa-load] removed local fixture ${filePath}`);
} catch {}
