# Client

Next.js application of BELTRIP: public site, account, trips and the Payload admin panel at `/admin`.

```bash
cp .env.example .env.local     # fill in the values
npm ci
npm run payload:migrate        # tables of the admin panel
npm run dev                    # http://localhost:3000, needs the server on :4000
```

`npm run type-check`, `npm run lint` and `npm test` need no services. How texts, data and large screens are organised: "Client Code Layout" in [AGENTS.md](../AGENTS.md). Admin accounts: [docs/admin-payload-deployment.md](../docs/admin-payload-deployment.md).

Keys of providers stay on the server. Never give them a `NEXT_PUBLIC_` name.
