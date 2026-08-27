import "../src/env.js";
import { query } from "../src/db.js";

type MissingRow = {
  id: string;
  name: string;
  rag_status: string | null;
  rag_indexed_at: Date | string | null;
  registry_keys: string[] | null;
};

const officialRows = await query<{ count: string | number }>(
  `SELECT COUNT(DISTINCT lc.id)::int AS count
     FROM public.location_catalog lc
     JOIN public.location_catalog_sources lcs ON lcs.catalog_id=lc.id
    WHERE lcs.metadata_json->>'sourceRegistry'='belarus-by-v2'
      AND lc.content_status='published' AND lc.is_active=true AND lc.alesya_enabled=true`,
);

const missing = await query<MissingRow>(
  `SELECT lc.id,lc.name,lc.rag_status,lc.rag_indexed_at,
          array_remove(array_agg(DISTINCT lcs.metadata_json->>'registryKey'),NULL) AS registry_keys
     FROM public.location_catalog lc
     JOIN public.location_catalog_sources lcs ON lcs.catalog_id=lc.id
     LEFT JOIN public.knowledge_chunks kc
       ON kc.source='location_catalog' AND kc.source_id=lc.id AND kc.id=('loc:' || lc.id)
    WHERE lcs.metadata_json->>'sourceRegistry'='belarus-by-v2'
      AND lc.content_status='published' AND lc.is_active=true AND lc.alesya_enabled=true
      AND (lc.rag_status<>'indexed' OR lc.rag_indexed_at IS NULL OR kc.id IS NULL)
    GROUP BY lc.id,lc.name,lc.rag_status,lc.rag_indexed_at
    ORDER BY lc.name,lc.id`,
);

const requiredKeys = [
  "alexandria-kupalle",
  "zditovo-st-nikita-wooden-church",
  "kalyadnyya-tsari-semezhava",
  "budslav-fest",
  "yuravski-karahod-pahost",
  "neglyubka-textile-tradition",
] as const;

const required = await query<{ registry_key: string; chunk_count: string | number }>(
  `SELECT wanted.registry_key,
          COUNT(DISTINCT kc.id)::int AS chunk_count
     FROM unnest($1::text[]) AS wanted(registry_key)
     LEFT JOIN public.location_catalog_sources lcs
       ON lcs.metadata_json->>'sourceRegistry'='belarus-by-v2'
      AND lcs.metadata_json->>'registryKey'=wanted.registry_key
     LEFT JOIN public.location_catalog lc
       ON lc.id=lcs.catalog_id AND lc.content_status='published' AND lc.is_active=true AND lc.alesya_enabled=true
     LEFT JOIN public.knowledge_chunks kc
       ON kc.source='location_catalog' AND kc.source_id=lc.id AND kc.id=('loc:' || lc.id)
    GROUP BY wanted.registry_key
    ORDER BY wanted.registry_key`,
  [[...requiredKeys]],
);

const missingRequired = required.filter((row) => Number(row.chunk_count ?? 0) < 1);
const report = {
  officialAlesyaCards: Number(officialRows[0]?.count ?? 0),
  missingOrStale: missing,
  requiredAnchors: required.map((row) => ({ key: row.registry_key, indexedChunks: Number(row.chunk_count ?? 0) })),
};
console.log(JSON.stringify(report, null, 2));

if (Number(officialRows[0]?.count ?? 0) < 1 || missing.length > 0 || missingRequired.length > 0) {
  console.error("[catalog-rag-release] NOT READY: one or more official BELTRIP cards are missing from Alesya's canonical RAG index.");
  process.exitCode = 3;
} else {
  console.log("[catalog-rag-release] READY: every published official BELTRIP card is indexed for Alesya, including UNESCO and Alexandria anchors.");
}
