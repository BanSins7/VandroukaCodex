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
NEXT_PUBLIC_APP_URL=https://vandrouka-green.vercel.app
NEXT_PUBLIC_API_URL=https://vandrouka-server.onrender.com/api
NEXT_PUBLIC_WS_URL=wss://vandrouka-server.onrender.com/ws
GROQ_API_KEY=...
DATABASE_URL=...
PAYLOAD_SECRET=...
```

Optional:

```env
NEXT_PUBLIC_OTP_URL=https://your-public-otp-host
GEMINI_API_KEY=...
```

Without `NEXT_PUBLIC_OTP_URL`, public transport routing gracefully falls back to car routing.
