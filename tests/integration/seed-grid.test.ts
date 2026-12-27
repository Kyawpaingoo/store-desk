import { spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { PrismaPg } from "@prisma/adapter-pg";
import { afterAll, expect, test } from "vitest";
import { prisma as mainDatabase } from "@/db/client";
import { PrismaClient } from "@/db/generated/client";
import { seedGrid } from "@/db/seed/seed-grid";
import { gridDatabaseUrl } from "@/db/seed/target";

const grid = new PrismaClient({
  adapter: new PrismaPg({ connectionString: gridDatabaseUrl(process.env) }),
});

function runSeed(env: Record<string, string> = {}) {
  const result = spawnSync("bun", ["src/db/seed/run-grid.ts"], {
    env: { ...process.env, ...env },
    encoding: "utf8",
  });
  return { status: result.status, output: result.stdout + result.stderr };
}

async function contents() {
  const [row] = await grid.$queryRaw<[{ rows: number; hash: string }]>`
    SELECT count(*)::int AS rows, md5(string_agg(line, '' ORDER BY line)) AS hash
    FROM (
      SELECT v::text AS line FROM variants v
      UNION ALL SELECT l::text FROM locations l
      UNION ALL SELECT s::text FROM stock_levels s
    ) AS lines`;
  return row;
}

afterAll(async () => {
  await grid.$disconnect();
  await mainDatabase.$disconnect();
});

test("a second run restores the same data after the grid was used", async () => {
  expect(runSeed()).toMatchObject({ status: 0 });
  const first = await contents();
  expect(first.rows).toBe(30_002);

  const level = await grid.stockLevel.findFirstOrThrow();
  const { variantId, locationId } = level;
  await grid.stockLevel.update({
    where: { variantId_locationId: { variantId, locationId } },
    data: { available: level.available + 1 },
  });
  const user = await grid.user.create({
    data: { name: "Gia Grid", email: "grid@example.com" },
  });
  await grid.stockBatch.create({
    data: {
      clientRequestId: randomUUID(),
      createdById: user.id,
      lines: {
        create: { variantId, locationId, fromQuantity: 1, toQuantity: 2 },
      },
    },
  });
  expect(await contents()).not.toEqual(first);

  expect(runSeed()).toMatchObject({ status: 0 });
  expect(await contents()).toEqual(first);
  expect(await grid.user.count()).toBe(1);
}, 120_000);

test("a remote host is refused without showing the password", () => {
  const { status, output } = runSeed({
    DIRECT_URL: "postgresql://user:remote-password@db.example.com/main",
    DEMO_MODE: "false",
  });

  expect(status).toBe(1);
  expect(output).toContain("only when DEMO_MODE=true");
  expect(output).not.toContain("remote-password");
});

test("the seed refuses any other database", async () => {
  await expect(seedGrid(mainDatabase)).rejects.toThrow(
    "The grid seed only writes to storedesk_grid.",
  );
});
