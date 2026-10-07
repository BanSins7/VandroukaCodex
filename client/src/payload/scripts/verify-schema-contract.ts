import nextEnv from "@next/env";
import { getPayload } from "payload";

import config from "../payload.config";

nextEnv.loadEnvConfig(process.cwd());

const cmsCollections = [
  "admin-users",
  "site-media",
  "site-settings",
  "site-links",
  "site-texts",
  "blog-posts",
  "pages",
  "page-blocks",
  "events",
] as const;

async function main() {
  const databaseUrl = process.env.DATABASE_URL?.trim();
  if (!databaseUrl) throw new Error("DATABASE_URL is required");

  const payload = await getPayload({ config });
  const verified: string[] = [];

  for (const collection of cmsCollections) {
    // This deliberately exercises Payload's generated Drizzle select for every
    // registered BELTRIP CMS collection. If code expects a column that an
    // explicit migration forgot to create, the deploy fails here before the
    // candidate is started.
    await payload.find({
      collection,
      depth: 0,
      limit: 1,
      overrideAccess: true,
      pagination: false,
    });
    verified.push(collection);
  }

  console.log(
    `[payload-schema] runtime contract OK for ${verified.length} collection(s): ${verified.join(", ")}`,
  );
}

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error("[payload-schema] runtime contract FAILED");
    console.error(error);
    process.exit(1);
  });
