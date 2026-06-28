# Vandrouka local backend

Express + WebSocket + **PostgreSQL** backend for trip workspace development.
Listens on `:4000`, REST under `/api/*`, WS under `/ws`.

## Quick start

```bash
# from repo root — start PostgreSQL
docker compose up -d

cd server
cp .env.example .env   # optional
npm install
npm run dev
```

## Configuration

| ENV | Default | Description |
|-----|---------|-------------|
| `PORT` | `4000` | HTTP + WS port |
| `DATABASE_URL` | `postgresql://vandrouka:vandrouka@localhost:5432/vandrouka` | PostgreSQL connection |
| `JWT_SECRET` | `dev-secret-change-me` | Access/refresh signing |
| `JWT_ACCESS_TTL` | `15m` | |
| `JWT_REFRESH_TTL` | `30d` | |
| `CORS_ORIGIN` | `http://localhost:3000` | Comma-separated origins |
| `SERVICE_TOKEN` | `dev-service-token-change-me` | Internal Alesya message route |
| `INTERNAL_AI_USER_ID` | `ai-guide` | AI message author id |
| `INTERNAL_AI_USER_NAME` | `Алеся` | AI display name |

Migrations run automatically on `npm run dev` / `npm start`.

Manual migrate: `npm run migrate`

## Client

`client/next.config.ts` proxies `/remote-api/*` → `http://localhost:4000/api/*`.
WS connects to `ws://localhost:4000/ws` in local dev.

## Trip workspace API (per section)

| Section | Endpoints |
|---------|-----------|
| Shell | `GET/PATCH/DELETE /trips/:id` |
| Chat | `GET/POST /trips/:id/messages`, reactions, polls, read receipts |
| Route | `GET/PUT /trips/:id/route` |
| Budget | `GET/PATCH /trips/:id/budget`, `POST .../expenses` |
| Calendar | `GET /trips/:id/calendar`, `PUT/DELETE .../events` |
| Booking | `GET/POST/PATCH /trips/:id/bookings` |
| Notes | `GET/POST/PATCH/DELETE /trips/:id/notes` |
| Locations | `GET /locations/catalog`, `GET/PUT /trips/:id/locations` |
| Group | `POST /trips/:id/invite`, members CRUD |
| Dashboard | `GET /trips`, `GET /news`, `GET /friends`, `GET/PATCH /profile` |
| Internal | `POST /internal/trips/:id/messages/ai` (service token) |

Demo trip `mock-group` is seeded on first startup (login: `demo-organizer@vandrouka.local` / `demo1234`).

## Smoke test

```bash
curl -X POST http://localhost:4000/api/auth/register \
  -H 'content-type: application/json' \
  -d '{"email":"a@a.com","password":"qwerty","name":"A"}'

TOKEN=$(curl -s -X POST http://localhost:4000/api/auth/login \
  -H 'content-type: application/json' \
  -d '{"email":"a@a.com","password":"qwerty"}' | jq -r .accessToken)

curl http://localhost:4000/api/trips/mock-group/route -H "authorization: Bearer $TOKEN"

# News feed (public)
curl http://localhost:4000/api/news

# Profile settings
curl http://localhost:4000/api/profile -H "authorization: Bearer $TOKEN"
curl -X PATCH http://localhost:4000/api/profile -H "authorization: Bearer $TOKEN" \
  -H 'content-type: application/json' \
  -d '{"preferences":{"pace":"Relaxed"}}'

# Friends
curl http://localhost:4000/api/friends -H "authorization: Bearer $TOKEN"
curl -X POST http://localhost:4000/api/friends/invites -H "authorization: Bearer $TOKEN" \
  -H 'content-type: application/json' \
  -d '{"origin":"http://localhost:3000"}'
```
