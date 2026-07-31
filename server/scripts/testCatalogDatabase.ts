import assert from "node:assert/strict";

import { pool, query, queryOne } from "../src/db.js";
import { seedLocationCatalog } from "../src/seeds/locationCatalog.js";
import { TOP_BELARUS_ATTRACTIONS } from "../src/seeds/attractions.js";

const databaseUrl = new URL(process.env.DATABASE_URL ?? "");
if (
  !["127.0.0.1", "localhost"].includes(databaseUrl.hostname) ||
  databaseUrl.port !== "55432" ||
  !databaseUrl.pathname.endsWith("_qa")
) {
  throw new Error("Catalog database test requires the isolated loopback QA database");
}

const sentinelId = "qa-catalog-preservation-sentinel";
const hiddenIds = ["qa-catalog-draft", "qa-catalog-rejected"];
const canonicalId = TOP_BELARUS_ATTRACTIONS[0]!.id;
const original = await queryOne<{
  content_status: string;
  is_active: boolean;
  moderated_at: Date | null;
  moderated_by: string | null;
  photo_source_url: string | null;
  photo_attribution: string | null;
  photo_license_code: string | null;
  photo_verified_at: Date | null;
  photo_approved: boolean;
  rag_status: string;
  rag_indexed_at: Date | null;
}>(
  `SELECT content_status,is_active,moderated_at,moderated_by,photo_source_url,
          photo_attribution,photo_license_code,photo_verified_at,photo_approved,
          rag_status,rag_indexed_at
   FROM location_catalog WHERE id=$1`,
  [canonicalId],
);

try {
  await seedLocationCatalog();
  await query(
    `INSERT INTO location_catalog(
       id,name_key,name,description_key,description,category,rating,price,duration,image,
       lat,lng,is_active,content_status,source_reference,name_ru,name_en,description_ru,
       description_en,locale_fallbacks,rag_status
     ) VALUES(
       $1,'qa.catalog.sentinel.name','QA preservation sentinel','qa.catalog.sentinel.description',
       'Non-canonical row that must survive seed reruns','culture',0,'','','',53.9,27.56,
       true,'published','qa-catalog:test-sentinel','QA preservation sentinel',
       'QA preservation sentinel','Non-canonical row that must survive seed reruns',
       'Non-canonical row that must survive seed reruns',ARRAY['be','zh'],'pending'
     ) ON CONFLICT(id) DO UPDATE SET content_status='published',is_active=true`,
    [sentinelId],
  );

  await query(
    `UPDATE location_catalog SET
       content_status='rejected',is_active=false,moderated_at=now(),moderated_by='qa-catalog@example.test',
       photo_source_url='https://example.test/source',photo_attribution='QA Photographer',
       photo_license_code='cc-by-4.0',photo_verified_at=now(),photo_approved=true,
       rag_status='indexed',rag_indexed_at=now()
     WHERE id=$1`,
    [canonicalId],
  );

  await seedLocationCatalog();
  await seedLocationCatalog();

  const canonicalCount = await queryOne<{ count: number }>(
    "SELECT count(*)::int AS count FROM location_catalog WHERE id = ANY($1::text[])",
    [TOP_BELARUS_ATTRACTIONS.map((place) => place.id)],
  );
  assert.equal(canonicalCount?.count, TOP_BELARUS_ATTRACTIONS.length, "seed must remain cardinality-idempotent");
  assert.equal(await queryOne("SELECT id FROM location_catalog WHERE id=$1", [sentinelId]).then(Boolean), true, "seed removed an unrelated row");

  const preserved = await queryOne<{
    content_status: string;
    is_active: boolean;
    photo_attribution: string | null;
    photo_approved: boolean;
    rag_status: string;
    rag_indexed_at: Date | null;
  }>(
    `SELECT content_status,is_active,photo_attribution,photo_approved,rag_status,rag_indexed_at
     FROM location_catalog WHERE id=$1`,
    [canonicalId],
  );
  assert.equal(preserved?.content_status, "rejected", "seed overrode moderation status");
  assert.equal(preserved?.is_active, false, "seed reactivated a moderated row");
  assert.equal(preserved?.photo_attribution, "QA Photographer", "seed replaced approved photo provenance");
  assert.equal(preserved?.photo_approved, true, "seed revoked approved photo rights");
  assert.equal(preserved?.rag_status, "indexed", "unchanged seed rerun reset RAG status");
  assert.ok(preserved?.rag_indexed_at, "unchanged seed rerun cleared RAG timestamp");

  for (const [id, status] of [[hiddenIds[0], "draft"], [hiddenIds[1], "rejected"]]) {
    await query(
      `INSERT INTO location_catalog(
         id,name_key,name,description_key,description,category,rating,price,duration,image,
         lat,lng,is_active,content_status,source_reference
       ) VALUES($1,$1,$1,$1,'QA hidden catalog row','culture',0,'','','',53.9,27.56,true,$2,$1)
       ON CONFLICT(id) DO UPDATE SET content_status=EXCLUDED.content_status,is_active=true`,
      [id, status],
    );
  }
  const leaked = await query<{ id: string }>(
    "SELECT id FROM location_catalog WHERE is_active=true AND content_status='published' AND id=ANY($1::text[])",
    [hiddenIds],
  );
  assert.deepEqual(leaked, [], "draft/rejected catalog rows entered the public set");

  console.log("Catalog database contracts: seed idempotency and preservation passed");
} finally {
  await query("DELETE FROM location_catalog WHERE id = ANY($1::text[])", [[sentinelId, ...hiddenIds]]);
  if (original) {
    await query(
      `UPDATE location_catalog SET
         content_status=$1,is_active=$2,moderated_at=$3,moderated_by=$4,
         photo_source_url=$5,photo_attribution=$6,photo_license_code=$7,
         photo_verified_at=$8,photo_approved=$9,rag_status=$10,rag_indexed_at=$11
       WHERE id=$12`,
      [
        original.content_status, original.is_active, original.moderated_at, original.moderated_by,
        original.photo_source_url, original.photo_attribution, original.photo_license_code,
        original.photo_verified_at, original.photo_approved, original.rag_status,
        original.rag_indexed_at, canonicalId,
      ],
    );
  } else {
    await query(
      `UPDATE location_catalog SET
         moderated_at=NULL,moderated_by=NULL,photo_source_url=NULL,photo_attribution=NULL,
         photo_license_code=NULL,photo_verified_at=NULL,photo_approved=false,
         content_status='pending',is_active=true,rag_status='pending',rag_indexed_at=NULL
       WHERE id=$1`,
      [canonicalId],
    );
    await seedLocationCatalog();
  }
  await pool.end();
}
