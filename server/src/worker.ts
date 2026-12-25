import "./env.js";
import { validateServerEnv } from "./env.js";
import { pool } from "./db.js";
import { acquireWorkerLock } from "./background/leaderLock.js";
import { prepareDatabase, startBackgroundJobs } from "./background/tasks.js";
import { installProcessGuards } from "./lib/processGuards.js";

/**
 * Background process: migrations, reference data, repairs, trip reminders,
 * knowledge indexing and catalog photos. It serves no HTTP traffic.
 */
async function main() {
  installProcessGuards("worker", () => pool.end());
  // Started by the web process: never outlive it.
  process.on("disconnect", () => process.exit(0));

  validateServerEnv();
  await acquireWorkerLock((err) => {
    console.error("[worker] database session lost", err);
    process.exit(1);
  });
  await prepareDatabase();
  startBackgroundJobs();
  console.log("[worker] ready");
}

main().catch((err) => {
  console.error("[worker] failed to start", err);
  process.exit(1);
});
