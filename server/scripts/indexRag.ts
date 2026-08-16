import "../src/env.js";
import { pool } from "../src/db.js";
import { indexKnowledgeBase } from "../src/rag/indexer.js";

async function main() {
  await indexKnowledgeBase();
}

main()
  .catch((error) => {
    console.error("[rag] FATAL", error instanceof Error ? error.stack ?? error.message : error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await pool.end().catch(() => undefined);
  });
