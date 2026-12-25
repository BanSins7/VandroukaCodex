# Vandrouka Backend

Express + WebSocket + PostgreSQL backend.

```bash
docker compose up -d postgres   # in the root, PostgreSQL on :5433
npm ci
npm run dev                     # http://localhost:4000
```

The web process answers requests. It starts a background worker that applies migrations, loads reference data, downloads exchange rates and sends reminders. `npm run db:prepare` does the database part once and exits.

`npm run type-check` and `npm test` need no database. `npm run test:db` is started by `npm run qa:db` in the root, see [docs/testing.md](../docs/testing.md).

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
- `SMTP_*` for the preferred SMTP email transport
- `RESEND_API_KEY` for the Resend fallback
- `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REFRESH_TOKEN`, `GOOGLE_REDIRECT_URI`, and `GMAIL_SENDER_EMAIL` for the optional Gmail API fallback
- `NOMINATIM_*`, `GEOCODER_*` for geocoding tuning

Health check:

```powershell
curl http://localhost:4000/api/health
```

Health response exposes the selected email provider readiness without secrets. Run
`npm run test:email` to verify provider selection, SMTP priority, and validation locally.

A demo account is created only with `ENABLE_DEV_USER_SEED=true` and never in production. Register in the local site instead.
