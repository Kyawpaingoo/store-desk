# StockDesk

StockDesk is a back office for one Shopify store. Staff change stock in a grid, review the changes and send them to Shopify without overwriting a newer number. It also works out what to reorder and takes each purchase order from draft to the supplier's answer.

It is a personal project that runs on Shopify development stores, built for about 200 product variants.

![The stock page: a grid with the SKU, product, variant, available quantity, last sync time and status of each item](docs/images/stock.png)

## Try it

Open <https://store-desk-staging.vercel.app> and sign in with the demo account:

| | |
| --- | --- |
| Email | `demo@storedesk.example` |
| Password | `storedesk-demo-2026` |

This is a staff account on a development store with test products. Everybody shares it, and a stock change that you save really goes to that store. Please do not enter personal information. The account does not exist on a local copy, see [Run it locally](#run-it-locally).

## The problem it solves

Two people can change the same stock number at the same time. One of them counts 40 shirts while an order lowers the number to 37. If the first person then saves 50, the sale is lost without a trace.

StockDesk sends each change together with the number the person saw. If Shopify holds another number by then, nothing is overwritten. The person sees both numbers and decides.

## What it does

**Stock**

- **Grid:** search, filters, sorting, keyboard editing and pasting a column from a spreadsheet.
- **Review:** edits wait in the browser until somebody checks and saves them.
- **Safe repeats:** a double click, a lost answer or a closed browser never makes the same change twice.
- **Activity:** who changed which number, when, and from what to what. Changes made in Shopify are listed too.

**Reordering**

- **Suggestions:** how many to order, based on the last 28 days of sales, the supplier's delivery time and the carton size. "Why this number?" shows the whole calculation.
- **Purchase orders:** one draft for each supplier, in USD, GBP or THB, with freight, duty and saved exchange rates.

**Approvals and suppliers**

- **Approvals:** a manager approves or rejects a submitted order, but never one they created.
- **Supplier link:** the supplier opens one order without an account, and accepts or declines it. The link works for 7 days, and a manager can cancel it. StockDesk does not send emails, so the manager sends the link.
- **Notifications:** a bell shows orders that need attention, answers, and saves that ended with conflicts.

**In the shop**

- **Low stock label:** a Liquid snippet for the Dawn theme. See [its install steps](theme/README.md).

## Who can do what

| Action | Staff | Manager | Supplier with a link |
| --- | --- | --- | --- |
| See, edit and save stock | Yes | Yes | No |
| Create and submit purchase orders | Yes | Yes | No |
| Change suppliers, reorder settings and exchange rates | No | Yes | No |
| Approve or reject an order | No | Yes, except their own | No |
| Create or cancel a supplier link | No | Yes | No |
| Import from Shopify | No | Yes | No |
| See one order, and accept or decline it | No | No | Yes |

The server checks these rules on every request.

## How a purchase order moves

```mermaid
stateDiagram-v2
  [*] --> Draft
  Draft --> Submitted: submit
  Submitted --> Draft: reject, with a reason
  Submitted --> Approved: approve
  Approved --> Sent: create supplier link
  Sent --> Accepted: supplier accepts
  Sent --> Declined: supplier declines
  Accepted --> Received: mark received
```

A manager can cancel an order until the supplier has answered. Marking an order as received does not change any stock: staff count the delivery and enter it in the stock grid.

## How it is built

| Part | Choice |
| --- | --- |
| App | Next.js, React, TypeScript in strict mode |
| Look | Tailwind CSS and shadcn/ui, light and dark |
| Grid and data loading | TanStack Table and TanStack Query |
| Database | PostgreSQL with Prisma |
| Sign-in | Better Auth, with email and password |
| Money and rates | Whole cents and decimal.js, never plain JavaScript decimals |
| Tests | Vitest, Testcontainers and Playwright |
| Hosting | Vercel and Neon, with nightly jobs on GitHub Actions |

```text
src/app/          pages and API routes
src/components/   what the user sees
src/modules/      business rules and database transactions
  shopify/        the only code that calls Shopify
  reorder/        pure calculations, without a database or Shopify
src/db/           schema and migrations
theme/            the low stock label
tests/            integration and browser tests
```

Shopify owns the stock numbers. StockDesk keeps a copy, so that the grid is fast, and holds everything that Shopify does not: suppliers, orders, approvals and the activity list.

## Run it locally

You need [Bun](https://bun.sh), Node.js 24 or later, and Docker.

1. Install the packages: `bun install`
2. Copy `.env.example` to `.env.local`. Fill in the first block and `POSTGRES_PASSWORD`. For both `DATABASE_URL` and `DIRECT_URL`, use `postgresql://storedesk:<POSTGRES_PASSWORD>@localhost:54329/storedesk`.
3. Start the database: `bun run db:up`
4. Apply the migrations: `bun run db:deploy`
5. Create an account: `bun run user:create --email you@example.com --name "Your Name" --role manager`
6. Start the app: `bun run dev`, then open <http://localhost:3000>

There is no public sign-up. Only the script creates accounts, and it asks for the password. For automation, set `USER_PASSWORD` instead. To try approvals you need two accounts, because managers cannot approve their own orders.

The grid is empty until you connect a store and import its products.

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

Shopify sends a webhook for every stock or product change. Two GitHub workflows also run each night:

| Workflow | Bangkok time | What it does |
| --- | --- | --- |
| Daily stock correction | About 02:07 | Compares all stock with Shopify, corrects StockDesk's copy and registers missing webhooks |
| Daily sales update | About 03:23 | Reads the sales of the last 28 complete days. It needs the `read_orders` permission, see stage 9 of the setup guide |

A workflow fails when something needs attention, and GitHub sends an email. Both can also be started by hand on the **Actions** page.

GitHub runs schedules only from the default branch, can start them late, and may switch them off in public repositories after 60 days without activity.

## Deployment

Every push to `main` runs the checks on GitHub and deploys to Vercel. Vercel applies the database migrations first. It does not wait for the checks on GitHub. [The hosting guide](docs/guides/hosting-setup.md) covers the setup.

After a deployment, open `/api/health` and the stock page. If something is wrong:

1. In Vercel, open **Deployments**, choose the last good one and select **Promote to Production**. The database stays as it is. Do not go back to a version from before purchase order approvals (`7b645b3`), because its activity page may fail on the newer events.
2. If data is damaged, restore the Neon database to a moment before the damage. Then import the catalogue in **Settings**, because Shopify holds the correct stock numbers.

Errors are in the **Logs** page of the Vercel project, as JSON with a request ID and without secrets.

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

## Limits

- One store, and no payments, barcode scanning or partial deliveries.
- Test orders count as sales, because a development store has no real ones.
- Tested in Chromium only.

## More documentation

- [Decisions](docs/decisions.md): what was chosen, and why
- [Project spec](docs/project-spec.md): the original plan. The decisions win where they differ
- [Progress](docs/progress.md): what was tested, and what was not
