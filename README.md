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

## Generated grid data

`bun run db:seed:grid` fills a separate database, `storedesk_grid`, with 10,000 variants in 2 locations, to test the grid at size. It creates the database on the server in `DIRECT_URL` when needed, and applies the migrations.

- The data is generated. It does not come from a shop, and it is never sent to Shopify. Do not run the app with real Shopify credentials against this database.
- Every run writes the same data. It replaces the variants, locations, stock levels and batches in `storedesk_grid`, and keeps the user accounts.
- It refuses a host that is not local, unless `DEMO_MODE=true`.

To use it, first comment out the `SHOPIFY_*` lines in `.env.local`, so the app cannot reach your store. Set `DATABASE_URL` in the shell to the same address ending in `/storedesk_grid`, then run `bun run user:create` once and `bun run dev`.

## Shopify

Follow [the setup guide](docs/guides/shopify-setup.md) to connect a development store. Then sign in as a manager, open **Settings** and import the catalogue.

| Command | Purpose |
| --- | --- |
| `bun run shopify:token` | Checks the connection and the granted scopes. Read-only |
| `bun run shopify:import-check` | Reads the whole catalogue and prints counts. Saves nothing |
| `bun run shopify:smoke` | Plans one stock change. Writes to the store only with `--apply` |
| `bun run shopify:check` | Checks our GraphQL against the pinned Shopify version |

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
