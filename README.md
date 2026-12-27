# StockDesk

A back office for one Shopify store. Staff edit stock in a grid, review the changes, and push them to Shopify without overwriting a newer number.

StockDesk is a personal project that runs on Shopify development stores.

## Run it locally

You need Bun, Node.js 24 or later, and Docker.

1. Install the packages: `bun install`
2. Copy `.env.example` to `.env.local` and fill in the first block and `POSTGRES_PASSWORD`. The local database URL is `postgresql://storedesk:<POSTGRES_PASSWORD>@localhost:54329/storedesk` for both `DATABASE_URL` and `DIRECT_URL`.
3. Start the database: `bun run db:up`
4. Apply the migrations: `bun run db:deploy`
5. Create an account: `bun run user:create --email you@example.com --name "Your Name" --role manager`
6. Start the app: `bun run dev`, then open <http://localhost:3000>

Public sign-up is disabled. Accounts are only created with the script, which asks for the password. For automation, set `USER_PASSWORD` instead.

## Checks

| Command | Purpose |
| --- | --- |
| `bun run lint` | ESLint |
| `bun run typecheck` | TypeScript |
| `bun run deps:check` | Fails on deprecated direct dependencies |
| `bun run test:unit` | Unit tests |
| `bun run test:integration` | Integration tests with PostgreSQL in Docker |
| `bun run build` | Production build |
| `bun run test:e2e` | Browser tests against the last build. Run `bunx playwright install chromium` once first |
