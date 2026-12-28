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

## Shopify

Follow [the setup guide](docs/guides/shopify-setup.md) to connect a development store. Then sign in as a manager, open **Settings** and import the catalogue.

| Command | Purpose |
| --- | --- |
| `bun run shopify:token` | Checks the connection and the granted scopes. Read-only |
| `bun run shopify:import-check` | Reads the whole catalogue and prints counts. Saves nothing |
| `bun run shopify:smoke` | Plans one stock change. Writes to the store only with `--apply` |
| `bun run shopify:webhooks` | Lists the registered webhooks. Registers missing ones only with `--url` |
| `bun run shopify:check` | Checks our GraphQL against the pinned Shopify version |

## Staying in step with Shopify

Shopify sends a webhook for every stock or product change. A GitHub workflow also compares all stock with Shopify each night at about 02:07 Bangkok time, and registers webhooks that have gone missing. It fails, and GitHub sends an email, when something needs attention.

GitHub runs schedules only from the default branch, can start them late, and may switch them off in public repositories after 60 days without activity.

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
