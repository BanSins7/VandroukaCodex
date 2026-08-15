import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const read = (p) => fs.readFileSync(path.join(root, p), "utf8");
const checks = [];
const check = (name, ok) => { checks.push({ name, ok: Boolean(ok) }); };

const migration = read("server/migrations/045_pgvector_rag.sql");
const fuzzyMigration = read("server/migrations/046_rag_fuzzy_search.sql");
const search = read("server/src/rag/search.ts");
const indexer = read("server/src/rag/indexer.ts");
const retriever = read("server/src/rag/retriever.ts");
const routePlaces = read("server/src/rag/routePlaces.ts");
const embeddings = read("server/src/rag/embeddings.ts");
const compose = read("docker-compose.yml");
const composeQa = read("docker-compose.qa.yml");
const pkg = JSON.parse(read("server/package.json"));

check("pgvector extension migration", /CREATE EXTENSION IF NOT EXISTS vector/i.test(migration));
check("pg_trgm fuzzy migration", /CREATE EXTENSION IF NOT EXISTS pg_trgm/i.test(fuzzyMigration));
check("knowledge title trigram index", /title gin_trgm_ops/i.test(fuzzyMigration));
check("fuzzy channel uses trigram similarity", /searchFuzzy/.test(search) && /word_similarity/.test(search) && /strict_word_similarity/.test(search));
check("hybrid weights FTS fuzzy vector", /hit\.score \* 0\.30/.test(search) && /hit\.score \* 0\.20/.test(search) && /hit\.score \* 0\.50/.test(search));
check("catalog hits deduplicated", /function dedupeHits/.test(retriever) && /catalogId/.test(retriever));
check("route catalog no longer loads every published row", !/const allRows = await query<RoutePlaceRow>/.test(routePlaces));
check("route catalog uses pg_trgm fuzzy candidates", /similarity\(COALESCE\(name/.test(routePlaces) && /word_similarity/.test(routePlaces));
check("vector(1536) column", /embedding vector\(1536\)/i.test(migration));
check("legacy JSON embeddings backfilled", /embedding_json::text::vector/i.test(migration));
check("HNSW cosine index", /USING hnsw \(embedding vector_cosine_ops\)/i.test(migration));
check("local Postgres uses pgvector image", /pgvector\/pgvector:0\.8\.6-pg16/.test(compose));
check("QA Postgres uses pgvector image", /pgvector\/pgvector:0\.8\.6-pg16/.test(composeQa));
check("vector search runs in SQL", /ORDER BY embedding <=> \$1::vector/.test(search));
check("legacy LIMIT 500 vector scan removed", !/LIMIT 500/.test(search));
check("location catalog no longer excluded from vector search", !/source <> 'location_catalog'/.test(search));
check("location embeddings enabled", /locationEmbeddings=true/.test(indexer) && !/embed: false/.test(indexer));
check("indexer writes native vector", /embedding = EXCLUDED\.embedding/.test(indexer));
check("batch embeddings implemented", /export async function embedTexts/.test(embeddings));
check("embedding provider fallbacks enabled", /allow_fallbacks:\s*true/.test(embeddings));
check("pgvector health check script", pkg.scripts?.["rag:pgvector:check"] === "tsx scripts/checkPgvectorRag.ts");
check("one-command RAG rebuild", pkg.scripts?.["rag:rebuild"] === "npm run migrate && npm run rag:index && npm run rag:pgvector:check");
check("semantic smoke test command", pkg.scripts?.["rag:search:smoke"] === "tsx scripts/testPgvectorSearch.ts");

for (const item of checks) console.log(`${item.ok ? "PASS" : "FAIL"} ${item.name}`);
const passed = checks.filter((item) => item.ok).length;
console.log(`${passed}/${checks.length} pgvector RAG checks passed`);
if (passed !== checks.length) process.exit(1);
