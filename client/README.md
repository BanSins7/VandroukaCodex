# Vandrouka Client

Next.js frontend for Vandrouka.

## Local

```powershell
npm install
npm run dev
```

Copy `.env.example` to `.env.local` and fill secrets locally.

## Production

Vercel build command:

```text
npm run build
```

Required Vercel environment variables:

```env
OPENROUTER_API_KEY=...
OPENROUTER_MODEL=google/gemini-2.5-flash-lite
NEXT_PUBLIC_APP_URL=https://vandrouka-green.vercel.app
NEXT_PUBLIC_API_URL=https://vandrouka-server.onrender.com/api
NEXT_PUBLIC_WS_URL=wss://vandrouka-server.onrender.com/ws
DATABASE_URL=...
PAYLOAD_SECRET=...
```

Alesya uses OpenRouter server-side. Never expose the key with a `NEXT_PUBLIC_`
prefix. Gemini 2.5 Flash-Lite is the default low-cost model; Gemini 2.5 Flash is
used as a fallback.

Optional:

```env
OTP_URL=http://127.0.0.1:8080
```

`OTP_URL` stays server-side. Browser calls `/api/routing/transit`; this avoids CORS,
mixed-content, and public OTP exposure. OpenTripPlanner 2.8+ Transmodel GraphQL is
required. Check gateway health with:

```text
GET /api/routing/transit
```

Without reachable OTP, UI reports service state and explicitly labels driving fallback.
