import "../src/env.js";
import pg from "pg";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const { Pool } = pg;
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const releasePath = process.argv[2] ?? path.join(__dirname, "customer137-v3", "catalog_release_137.json");

const release = JSON.parse(fs.readFileSync(releasePath, "utf8"));
const items = release.items as Array<any>;

const publicIds = items.filter((x) => x.publication_mode === "public").map((x) => x.catalog_id);
const nonPublicIds = items.filter((x) => x.publication_mode !== "public").map((x) => x.catalog_id);

const pool = new Pool({ connectionString: process.env.DATABASE_URL });

async function main() {
  const pub = await pool.query(
    `SELECT lc.id,lc.rag_status,lc.rag_indexed_at,kc.id AS chunk_id
     FROM public.location_catalog lc
     LEFT JOIN public.knowledge_chunks kc
       ON kc.source='location_catalog' AND kc.source_id=lc.id
     WHERE lc.id=ANY($1::text[])
       AND lc.is_active=true
       AND lc.content_status='published'
       AND lc.alesya_enabled=true
       AND lc.rag_status='indexed'
       AND lc.rag_indexed_at IS NOT NULL
       AND kc.id IS NOT NULL`,
    [publicIds]
  );

  if (pub.rows.length !== 107) {
    const ok = new Set(pub.rows.map((r:any) => r.id));
    const bad = publicIds.filter((id:string) => !ok.has(id));
    console.log("PUBLIC RAG FAIL:", bad);
    throw new Error(`RAG/public check ${pub.rows.length}/107`);
  }

  const stale = await pool.query(
    `SELECT lc.id,kc.id AS chunk_id
     FROM public.location_catalog lc
     LEFT JOIN public.knowledge_chunks kc
       ON kc.source='location_catalog' AND kc.source_id=lc.id
     WHERE lc.id=ANY($1::text[])
       AND (
         lc.is_active=true
         OR lc.content_status='published'
         OR lc.alesya_enabled=true
         OR kc.id IS NOT NULL
       )`,
    [nonPublicIds]
  );

  if (stale.rows.length) {
    console.log("NON-PUBLIC LEAKS:", stale.rows);
    throw new Error(`Non-public/RAG leak: ${stale.rows.length}`);
  }

  console.log("===== POST-RAG VALIDATION COMPLETE =====");
  console.log("Public cards in RAG: 107/107");
  console.log("Non-public cards in RAG: 0/30");
}

main()
  .finally(() => pool.end())
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
