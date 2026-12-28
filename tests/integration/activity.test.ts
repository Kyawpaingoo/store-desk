import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, expect, test } from "vitest";
import { prisma } from "@/db/client";
import { activityQuerySchema } from "@/modules/activity/activity";
import { getActivityPage } from "@/modules/activity/activity-feed";

// Events are never deleted and other test files share the database, so each check filters on an
// SKU or a person that only this file has.
const TAG = randomUUID().slice(0, 8);
const batchId = randomUUID();
const SAME_TIME = new Date("2026-12-28T05:00:00Z");
let personId: string;

const read = (params: Record<string, unknown>, pageSize?: number) =>
  getActivityPage(activityQuerySchema.parse(params), pageSize);

beforeAll(async () => {
  const [person, location] = await Promise.all([
    prisma.user.create({
      data: { name: "Ann Activity", email: `${TAG}@example.com` },
    }),
    prisma.location.create({
      data: {
        shopifyLocationId: "gid://shopify/Location/910000001",
        name: "Activity place",
        active: true,
      },
    }),
  ]);
  personId = person.id;
  const variants = await prisma.variant.createManyAndReturn({
    data: [`${TAG}_A`, `${TAG}xB`].map((sku, index) => ({
      shopifyVariantId: `gid://shopify/ProductVariant/91000000${index}`,
      shopifyInventoryItemId: `gid://shopify/InventoryItem/91000000${index}`,
      shopifyProductId: "gid://shopify/Product/910000001",
      sku,
      productTitle: "Activity tee",
      variantTitle: "S",
      tracked: true,
    })),
  });

  const change = { locationId: location.id, fromQuantity: 1, toQuantity: 2 };
  const common = { entityType: "variant", createdAt: SAME_TIME } as const;
  await prisma.activityEvent.createMany({
    data: [
      ...variants.map(({ id }) => ({
        ...common,
        actorType: "user" as const,
        actorId: personId,
        type: "stock_applied" as const,
        entityId: id,
        data: { ...change, batchId, lineId: randomUUID() },
      })),
      {
        ...common,
        actorType: "shopify",
        type: "stock_changed",
        entityId: variants[0].id,
        data: change,
      },
      {
        ...common,
        actorType: "system",
        type: "stock_reconciled",
        entityId: variants[0].id,
        data: change,
      },
      {
        actorType: "user",
        actorId: personId,
        type: "batch_saved",
        entityType: "stock_batch",
        entityId: batchId,
        data: { lines: 2, note: null },
        createdAt: new Date("2026-12-28T06:00:00Z"),
      },
    ],
  });
});

afterAll(() => prisma.$disconnect());

test("an entry shows who, what and where, newest first", async () => {
  const { entries, nextCursor } = await read({ by: personId });
  expect(nextCursor).toBeNull();
  expect(entries).toHaveLength(3);
  expect(entries[0]).toMatchObject({
    who: "Ann Activity",
    details: { type: "batch_saved" },
    variant: null,
    locationName: null,
    batchId,
  });
  expect(entries[1]).toMatchObject({
    details: { type: "stock_applied", data: { fromQuantity: 1, toQuantity: 2 } },
    variant: { productTitle: "Activity tee" },
    locationName: "Activity place",
    batchId,
  });
});

test("the filters narrow the list together", async () => {
  const sources = async (params: Record<string, string>) =>
    (await read({ sku: TAG, ...params })).entries.map(({ who }) => who);

  expect(await sources({})).toHaveLength(4);
  expect(await sources({ by: "shopify" })).toEqual(["Shopify"]);
  expect(await sources({ by: "system" })).toEqual(["Scheduled job"]);
  expect(await sources({ type: "stock_changed" })).toEqual(["Shopify"]);
  expect(await sources({ type: "stock_changed", by: personId })).toEqual([]);
});

test("an SKU matches any case, and its wildcards are plain characters", async () => {
  expect((await read({ sku: `${TAG.toUpperCase()}_a` })).entries).toHaveLength(3);
  expect((await read({ sku: `${TAG}%A` })).entries).toEqual([]);
});

test("pages neither repeat nor skip entries with the same time", async () => {
  const seen: string[] = [];
  let before: string | null = null;
  do {
    const page = await read({ sku: TAG, before: before ?? undefined }, 1);
    seen.push(...page.entries.map(({ id }) => id));
    before = page.nextCursor;
  } while (before !== null);
  expect(seen).toHaveLength(4);
  expect(new Set(seen).size).toBe(4);
});

test("invalid parameters are ignored", () => {
  expect(
    activityQuerySchema.parse({
      by: "x",
      type: ["stock_applied", "batch_saved"],
      sku: "a\0",
      before: "0000-01-01T00:00:00Z_x",
    }),
  ).toEqual({ sku: "" });
});
