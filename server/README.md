# Vandrouka Server

Express API and WebSocket backend for Vandrouka.

## Local

```powershell
npm install
npm run dev
```

Copy `.env.example` to `.env` and fill local values.

## Production

Render build command:

```text
npm install && npm run build
```

Render start command:

```text
npm start
```

Health check:

```text
/health
```

Required Render environment variables:

```env
NODE_ENV=production
DATABASE_URL=...
JWT_SECRET=...
JWT_REFRESH_SECRET=...
FRONTEND_URL=https://vandrouka-green.vercel.app
```

Optional mail/rate-limit variables are documented in `.env.example`.
