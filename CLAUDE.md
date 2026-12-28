@AGENTS.md

# StockDesk

Back office for one Shopify store. Staff edit stock in a grid, review the changes, and push them to Shopify without overwriting a newer number.

## Read first

1. [docs/decisions.md](docs/decisions.md): decisions and spec adjustments. It wins over the spec.
2. [docs/project-spec.md](docs/project-spec.md): the product spec. Do not edit it.
3. [docs/progress.md](docs/progress.md): current step, test evidence, open questions.

## Rules

| File | Applies to |
| --- | --- |
| [no-deprecated.md](docs/rules/no-deprecated.md) | All code and dependencies |
| [comments.md](docs/rules/comments.md) | All code |
| [react.md](docs/rules/react.md) | Components and hooks |
| [nextjs.md](docs/rules/nextjs.md) | `src/app`, `src/proxy.ts`, server code |
| [prisma.md](docs/rules/prisma.md) | `src/db` and every query |

## Structure

- Route handlers check the session, validate input with Zod and call a module. Nothing else.
- `src/modules/*` own business rules and transactions.
- `src/modules/shopify` is the only code that calls Shopify. Tests use a fake with the same interface.
- `src/modules/reorder` is pure: no database, no Shopify.
- Check permissions on the server for every request.

## Commands

Use bun, never npm, yarn or pnpm, to install or run scripts.

| Command | Purpose |
| --- | --- |
| `bun run dev` | Development server |
| `bun run lint` / `bun run typecheck` | Static checks |
| `bun run deps:check` | Fails on deprecated direct dependencies |
| `bun run test:unit` | Vitest unit tests |
| `bun run test:integration` | Vitest with PostgreSQL in Docker |
| `bun run test:e2e` | Playwright with the fake Shopify client |
| `bun run shopify:token` | Checks the store connection. Read-only |
| `bun run shopify:smoke` | Plans one stock change. Writes only with `--apply`, which needs the user's go-ahead |
| `bun run shopify:import-check` | Runs the bulk query against the store and prints counts. Changes no store data |
| `bun run shopify:webhooks` | Lists the webhooks. Registers missing ones only with `--url`, which needs the user's go-ahead |
| `bun run shopify:check` | Checks our GraphQL against the pinned schema for errors and deprecated fields |
| `bun run build` | Production build |

## Workflow

- Build the 18 steps in spec section 10 in order, one commit per step.
- Prefer the simplest thing that works for about 200 variants. Do not build for scale or for a second environment.
- Work directly. Use the agents in `.claude/agents/` only when the user asks, except `reviewer`, which runs once at the end of each version.
- Pause for the user's review at the end of each version.
- Never push, deploy or change a real Shopify store without the user's go-ahead.
- Never print, log or commit secrets. Real values live in `.env.local`.

A step is done when its tests pass and `docs/progress.md` records the evidence. Anything not run is recorded as not run.
