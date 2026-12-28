import { spawnSync } from "node:child_process";
import { readdirSync } from "node:fs";
import { createRequire } from "node:module";
import { PrismaPg } from "@prisma/adapter-pg";
import { afterAll, beforeAll, expect, test } from "vitest";
import { PrismaClient } from "@/db/generated/client";

const prismaCli = createRequire(import.meta.url).resolve(
  "prisma/build/index.js",
);

const url = new URL(process.env.DIRECT_URL ?? "");
url.pathname = "/migrations_test";

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: url.toString() }),
});

function runPrisma(...args: string[]) {
  const result = spawnSync("node", [prismaCli, ...args], {
    env: { ...process.env, DIRECT_URL: url.toString() },
    encoding: "utf8",
  });
  return { status: result.status, output: result.stdout + result.stderr };
}

let deployed: ReturnType<typeof runPrisma>;

beforeAll(() => {
  deployed = runPrisma("migrate", "deploy");
}, 60_000);

afterAll(() => prisma.$disconnect());

test("every migration applies to an empty database", async () => {
  expect(deployed).toMatchObject({ status: 0 });

  const folders = readdirSync("src/db/migrations", { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort();
  const applied = await prisma.$queryRaw<{ name: string }[]>`
    SELECT migration_name AS name FROM _prisma_migrations
    WHERE finished_at IS NOT NULL ORDER BY migration_name`;
  expect(applied.map(({ name }) => name)).toEqual(folders);
});

test("the migrated database matches the schema", () => {
  const diff = runPrisma(
    "migrate",
    "diff",
    "--from-config-datasource",
    "--to-schema=src/db/schema.prisma",
    "--exit-code",
  );

  expect(diff.output).toContain("No difference detected");
  expect(diff.status).toBe(0);
});

test("the indexes from the spec exist", async () => {
  const rows = await prisma.$queryRaw<{ definition: string }[]>`
    SELECT indexdef AS definition FROM pg_indexes WHERE schemaname = 'public'`;
  const definitions = rows.map(({ definition }) => definition).join("\n");

  for (const expected of [
    "variants USING btree (product_title, id)",
    "variants USING btree (sku, id)",
    "variants USING gin (sku gin_trgm_ops, product_title gin_trgm_ops)",
    "stock_levels USING btree (location_id, available, variant_id)",
    "activity_events USING btree (created_at DESC, id DESC)",
    "stock_batch_lines USING btree (batch_id, status)",
    "sync_runs USING btree (type) WHERE (status = 'running'::sync_status)",
    "supplier_items USING btree (variant_id) WHERE preferred",
    "fx_rates USING btree (from_currency, to_currency, effective_at DESC, created_at DESC, id DESC)",
    "purchase_orders USING btree (created_at DESC, id DESC)",
    "purchase_orders USING btree (status, created_at DESC, id DESC)",
    "purchase_order_lines USING btree (variant_id)",
    "supplier_links USING btree (purchase_order_id) WHERE ((revoked_at IS NULL) AND (responded_at IS NULL))",
    "notifications USING btree (user_id) WHERE (read_at IS NULL)",
  ]) {
    expect(definitions).toContain(expected);
  }
});
