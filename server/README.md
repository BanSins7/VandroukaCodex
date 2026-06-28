# Vandrouka Backend

Express + WebSocket + PostgreSQL backend.

Local runtime:

```powershell
cd D:\Vandrouka
docker compose up -d
cd server
npm install
npm run dev
```

Local env: copy `server/.env.example` to `server/.env.local`.
Production env: keep `server/.env.production` on the VPS only.
Committed example: `server/.env.example`.

`npm run dev` loads `.env.local` by default. `NODE_ENV=production` or `APP_ENV=production` loads `.env.production`. Real process env wins over file env. Do not commit real env files.

Required:

- `DATABASE_URL`
- `JWT_SECRET`
- `SERVICE_TOKEN`
- `CORS_ORIGIN`
- `FRONTEND_URL`

Optional:

- `OPENROUTER_API_KEY` or `OPENAI_API_KEY` for RAG embeddings
- `SMTP_*`, `EMAIL_FROM`, `SUPPORT_EMAIL` for email
- `NOMINATIM_*`, `GEOCODER_*` for geocoding tuning

Health check:

```powershell
curl http://localhost:4000/api/health
```

Demo login seeded on startup:

```text
bazykserafim@gmail.com / demo1234
```
