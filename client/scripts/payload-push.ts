/**
 * One-shot Payload schema push.
 * Initializes Payload (push:true when NODE_ENV !== "production"), which makes
 * the postgres adapter create any missing tables/columns, then exits.
 *
 * Run: DATABASE_URL=postgresql://... npx tsx scripts/payload-push.ts
 * (NODE_ENV must NOT be "production" so push is enabled.)
 */
import { getPayload } from "payload";
import config from "../src/payload/payload.config";

async function main() {
  const payload = await getPayload({ config });
  console.log("[payload-push] Payload initialized — schema push complete.");
  // List collections to confirm
  const colls = Object.keys(payload.collections);
  console.log("[payload-push] collections:", colls.join(", "));
  process.exit(0);
}

main().catch((err) => {
  console.error("[payload-push] FAILED:", err);
  process.exit(1);
});
