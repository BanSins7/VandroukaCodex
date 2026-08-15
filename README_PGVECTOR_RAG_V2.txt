Vandrouka pgvector RAG v2 — hybrid FTS + pg_trgm fuzzy + pgvector semantic

This patch supersedes pgvector RAG v1.

What it changes:
- knowledge_chunks.embedding vector(1536) + HNSW cosine index (migration 045)
- keep legacy embedding_json for rollback/backfill
- pg_trgm fuzzy title index for knowledge_chunks (migration 046)
- hybrid retrieval weights: FTS 30% + fuzzy 20% + pgvector 50%
- strong fuzzy title matches receive a small exact-name boost
- location_catalog embeddings are enabled again
- catalog SQL retrieval uses fuzzy/token candidate selection instead of loading the entire published catalog into Node.js
- catalog candidates from direct SQL and RAG are deduplicated by catalogId
- embedding generation stays batched

LOCAL INSTALL / TEST
1) Overlay this archive onto C:\vandrouka\
2) Run from repo root:
   npm run qa:pgvector-rag
   Expected: 23/23
3) Stop backend and switch local Postgres image without deleting volume:
   docker compose -f docker-compose.yml -f docker-compose.local.yml down
   docker compose -f docker-compose.yml -f docker-compose.local.yml pull postgres
   docker compose -f docker-compose.yml -f docker-compose.local.yml up -d postgres
4) Run:
   cd C:\vandrouka\server
   npm run migrate
   npm run rag:pgvector:check
   npm run rag:index
   npm run rag:pgvector:check
   npm run rag:search:smoke
   npm run build

VPS PRE-FLIGHT — DO THIS BEFORE DEPLOYING MIGRATION 045
Run on VPS:
  sudo -u postgres psql -Atc "SHOW server_version;"
  sudo -u postgres psql -Atc "SELECT name, default_version, installed_version FROM pg_available_extensions WHERE name IN ('vector','pg_trgm');"
  cat /etc/os-release | head

Do not restart production with migration 045 until the vector extension files are installed for the VPS PostgreSQL major version.
