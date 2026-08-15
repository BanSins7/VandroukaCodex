Vandrouka Belarus.travel v3.1.2

Fixes npm run rag:index so it loads server/.env.local (or .env.production in production) via src/env.ts before importing the RAG indexer.

No need to rerun the 100-card scrape or snapshot import.
After overlaying this patch into C:\vandrouka\ run:
  cd C:\vandrouka\server
  npm run rag:index
