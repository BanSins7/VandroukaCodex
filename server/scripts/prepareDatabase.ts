/** One-off run of the worker's database step: migrations, reference data and repairs. */
import "../src/env.js";
import { pool } from "../src/db.js";
import { prepareDatabase } from "../src/background/tasks.js";

prepareDatabase()
  .then(() => pool.end())
  .catch((err) => {
    console.error("[db:prepare] failed", err);
    process.exit(1);
  });
