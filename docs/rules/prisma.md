# Prisma

Version 7.10.1, pinned exactly. The public docs now default to Prisma 8, which has a different API. Use the pages under `https://www.prisma.io/docs/orm/v7/`.

## Setup

- `prisma.config.ts` holds the schema path, migrations path, seed command and database URL.
- Generator `prisma-client` with an explicit `output`. Generated code is not committed, edited or linted.
- One shared client in `src/db/client.ts`, using `@prisma/adapter-pg`. Never create another in app code.
- `DATABASE_URL` is Neon's pooled URL, for the app. `DIRECT_URL` is the direct URL, for migrations.

## Schema

- Models in PascalCase and fields in camelCase, mapped to snake_case with `@@map` and `@map`.
- UUID primary keys. Dates use `@db.Timestamptz(3)`, because JavaScript dates drop microseconds and a cursor could then skip rows.
- Money is `BigInt` in minor units with a currency code. Rates are `Decimal @db.Decimal(18, 8)`.
- Use enums for fixed statuses. State `onDelete` on every relation.
- Index foreign keys and every column set used to filter, sort or page.

## Migrations

- `migrate dev` locally, `migrate deploy` in CI and production. Never `db push`.
- Commit every migration. Never edit one that has been applied elsewhere.
- For trigram indexes, partial unique indexes and CHECK constraints, use `migrate dev --create-only` and edit the SQL.
- Migrations must work with the old and new code. Add first, remove in a later release.

## Queries

- `select` only the fields needed.
- No queries inside a loop. Use `in`, a relation query or a bulk write.
- Use cursor paging for the grid and activity feed, never `skip` for long lists.
- Give every list query a limit and a stable order that ends with a unique column.
- Handle known error codes, such as `P2002` for a unique conflict. Do not check first and insert later.

## Transactions

- Keep them short. Never call Shopify or any network service inside one.
- Use `tx` for every query inside the callback.
- Protect against races with constraints, conditional updates or row locks, not with application checks alone.

## Raw SQL

- Use it when Prisma cannot express the query: `FOR UPDATE SKIP LOCKED`, bulk upserts, and "update only if newer".
- Only tagged `$queryRaw` and `$executeRaw`. `$queryRawUnsafe`, `$executeRawUnsafe` and `Prisma.raw` with input are banned.
- Validate the returned rows with Zod or a precise type, and cover the query with an integration test.

## JSON

`BigInt` and `Decimal` do not serialise safely. Convert them to strings at the module boundary.
