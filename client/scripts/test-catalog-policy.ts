import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

function source(path: string): string {
  return readFileSync(resolve(path), "utf8");
}

const adminCatalog = source("src/app/api/admin/content/catalog/[id]/route.ts");
assert.match(
  adminCatalog,
  /requireAdmin\(req\.headers, \["superadmin", "admin", "content-manager"\]\)/,
  "catalog moderation must keep the content role allowlist",
);
assert.match(adminCatalog, /rag_status\s*=\s*['\\]?pending/, "catalog edits must enter pending RAG state");
assert.match(adminCatalog, /rag_status\s*=\s*['\\]?indexed/, "successful reindex must be persisted");

const ragRetry = source("src/app/api/admin/content/catalog/[id]/rag/route.ts");
assert.match(ragRetry, /rag\s*=\s*"pending"/, "failed RAG retry must retain the pending state");
assert.match(
  ragRetry,
  /rag === "updated" \? "indexed" : "pending"/,
  "failed RAG retry must persist pending instead of indexed",
);
assert.match(
  ragRetry,
  /requireAdmin\(req\.headers, \["superadmin", "admin", "content-manager"\]\)/,
  "RAG retry must keep the content role allowlist",
);

const photoResolver = source("src/lib/catalogPhoto.ts");
assert.doesNotMatch(photoResolver, /placeImageFallback/, "catalog photos must not use generic travel fallbacks");

const catalogImage = source("src/components/trip-workspace/CatalogImage.tsx");
assert.match(catalogImage, /if \(!src \|\| failed\) return null/, "broken photos must collapse their image region");
assert.doesNotMatch(catalogImage, /<SafeImage|placeImageFallback|return\s+fallback/, "broken photos must not render fallback art");

const publicCatalog = source("src/components/screens/CatalogScreenClient.tsx");
assert.match(publicCatalog, /photo\.attribution/, "public cards must render photo attribution");
assert.match(publicCatalog, /photo\.sourceUrl/, "public cards must link to the photo source");
assert.match(publicCatalog, /unknownPrice/, "public filters must expose unknown-price policy");

console.log("Catalog client policy: all assertions passed");
