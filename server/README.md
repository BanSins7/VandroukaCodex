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
- `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, and `EMAIL_FROM` for SMTP email
- `RESEND_API_KEY` and `EMAIL_FROM` for Resend fallback (verified sender domain required)
- `NOMINATIM_*`, `GEOCODER_*` for geocoding tuning

Health check:

```powershell
curl http://localhost:4000/api/health
```

Health response exposes SMTP readiness without secrets. Run `npm run test:email`
to verify SMTP transport code locally; production delivery still requires valid
mailbox credentials and sender-domain DNS.

Demo login seeded on startup:

```text
bazykserafim@gmail.com / demo1234
```
