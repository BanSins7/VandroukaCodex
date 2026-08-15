Vandrouka Belarus.travel parser v3.1

New staged real-publication workflow:

1) 100-card real preview (writes current configured PostgreSQL only if coverage >=75%, imports downloaded WebP photos, then refreshes Alesya RAG):

  cd C:\vandrouka\server
  npm run catalog:belarus-travel:preview100

Snapshot: server\.cache\belarus-travel-preview-100\

2) After reviewing the 100-card preview, 3000-card real batch:

  npm run catalog:belarus-travel:production3000

Snapshot: server\.cache\belarus-travel-production-3000\

Both commands:
- run migrations and parser tests;
- scrape exactly the requested number of landmark pages;
- download real photos and normalize them to WebP;
- require >=75% trustworthy coordinate coverage before any snapshot DB import;
- import only ready non-lodging attractions;
- preserve unresolved/lodging/failed rows only in the snapshot;
- import the already-downloaded WebP bytes (no second Belarus.travel photo fetch);
- preserve moderated rows;
- run npm run rag:index automatically after a successful import.

IMPORTANT DATABASE SCOPE:
The command writes to whatever DATABASE_URL is configured for that server process. Running it on a local Windows environment updates the local platform. The public beltripplanner.com database is updated only when the command is run on the VPS production environment after deployment.

Do not copy server/geoapify.local.key from this archive: v3.1 does not contain any API key. Keep the existing local key from v3.0/v2.9 on your machine.
