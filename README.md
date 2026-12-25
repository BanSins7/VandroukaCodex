# BELTRIP

Travel planning platform for Belarus: public catalog and event calendar, trip planner, group trips with chat, route, calendar and budget, the AI guide Alesya, and an admin panel.

| Folder | Contents |
|---|---|
| `client/` | Next.js application: public site, personal account, trips, Payload admin panel |
| `server/` | Express API, background worker, SQL migrations |
| `qa/` | Isolated test stack, API, browser, database and load tests, release gate |
| `docs/` | Instructions and contracts, start with [docs/README.md](docs/README.md) |
| `scripts/`, `ops/`, `deploy.sh` | Release and backup tools |
| `data/`, `dev/`, `tools/` | Source data and one-off tools |

## Start locally

Needs Node.js 22, PostgreSQL 16 with pgvector and the `.env` files made from `client/.env.example` and `server/.env.example`.

```bash
docker compose up -d postgres                      # PostgreSQL on :5433
npm ci --prefix server && npm ci --prefix client
npm --prefix server run dev                        # API on :4000, applies migrations through its worker
npm --prefix client run payload:migrate            # admin panel tables
npm --prefix client run dev                        # site on :3000
```

Tests: [docs/testing.md](docs/testing.md). Rules for every change: [AGENTS.md](AGENTS.md).

A push to `deploy` releases to production. Read [docs/production-deployment-runbook.md](docs/production-deployment-runbook.md) first.
