/**
 * Runs the server tests that need PostgreSQL against a database of their own.
 * The database is created from nothing, so every run also proves that the migrations and the
 * reference data work on an empty installation. It is dropped at the end.
 */
import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import path from "node:path";
import { loadRuntimeEnv, repoRoot } from "./env/runtime.mjs";
import { assertQaDatabaseUrl } from "./env/safety.mjs";

const runtime = loadRuntimeEnv(true);
const database = "vandrouka_contracts_qa";
const target = new URL(runtime.QA_DATABASE_URL);
target.pathname = `/${database}`;
const databaseUrl = target.toString();
assertQaDatabaseUrl(databaseUrl);

const { Client } = createRequire(path.join(repoRoot, "server", "package.json"))("pg");

async function recreate(create) {
  const client = new Client({ connectionString: runtime.QA_DATABASE_URL });
  await client.connect();
  try {
    await client.query(`DROP DATABASE IF EXISTS ${database} WITH (FORCE)`);
    if (create) await client.query(`CREATE DATABASE ${database}`);
  } finally {
    await client.end();
  }
}

function npm(script) {
  const windows = process.platform === "win32";
  const result = spawnSync(windows ? "cmd.exe" : "npm", windows ? ["/d", "/s", "/c", `npm run ${script}`] : ["run", script], {
    cwd: path.join(repoRoot, "server"),
    env: { ...process.env, DATABASE_URL: databaseUrl, QA_DATABASE_URL: databaseUrl, QA_AUTH_ATTEMPTS: "" },
    stdio: "inherit",
  });
  return result.status === 0;
}

await recreate(true);
const passed = npm("db:prepare") && npm("test:db");
await recreate(false);
console.log(passed ? "Database tests passed" : "Database tests failed");
if (!passed) process.exitCode = 1;
