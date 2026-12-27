import { randomInt, randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { prisma } from "@/db/client";
import type { Prisma } from "@/db/generated/client";

const MISSING_ID = "00000000-0000-4000-8000-000000000000";

let userId: string;
let batchId: string;
let locationId: string;

const shopifyNumber = () => randomInt(1, 2 ** 47);

function variantData(): Prisma.VariantUncheckedCreateInput {
  return {
    shopifyVariantId: `gid://shopify/ProductVariant/${shopifyNumber()}`,
    shopifyInventoryItemId: `gid://shopify/InventoryItem/${shopifyNumber()}`,
    shopifyProductId: `gid://shopify/Product/${shopifyNumber()}`,
    sku: "SKU-1",
    productTitle: "Shirt",
    variantTitle: "Navy / M",
    tracked: true,
  };
}

async function createVariant() {
  const variant = await prisma.variant.create({ data: variantData() });
  return variant.id;
}

async function lineData(): Promise<Prisma.StockBatchLineUncheckedCreateInput> {
  return {
    batchId,
    variantId: await createVariant(),
    locationId,
    fromQuantity: 12,
    toQuantity: 20,
  };
}

function eventData(): Prisma.ActivityEventUncheckedCreateInput {
  return {
    actorType: "user",
    actorId: userId,
    type: "batch_saved",
    entityType: "stock_batch",
    entityId: batchId,
  };
}

async function expectViolation(write: Promise<unknown>, constraint: string) {
  const error: unknown = await write.then(
    () => undefined,
    (reason: unknown) => reason,
  );
  expect(error, `${constraint} accepted the write`).toBeInstanceOf(Error);
  const { message, meta } = error as Error & { meta?: unknown };
  expect(`${message} ${JSON.stringify(meta)}`).toContain(constraint);
}

beforeAll(async () => {
  const user = await prisma.user.create({
    data: { name: "Sam Schema", email: "schema@example.com" },
  });
  userId = user.id;
  const batch = await prisma.stockBatch.create({
    data: { clientRequestId: randomUUID(), createdById: userId },
  });
  batchId = batch.id;
  const location = await prisma.location.create({
    data: {
      shopifyLocationId: `gid://shopify/Location/${shopifyNumber()}`,
      name: "Main warehouse",
      active: true,
    },
  });
  locationId = location.id;
});

afterAll(() => prisma.$disconnect());

describe("variants and locations", () => {
  test.each([
    ["shopifyVariantId", "variants_shopify_variant_id_check"],
    ["shopifyInventoryItemId", "variants_shopify_inventory_item_id_check"],
    ["shopifyProductId", "variants_shopify_product_id_check"],
  ])("%s must be a GID of its own type", async (field, constraint) => {
    for (const id of ["123", "gid://shopify/Location/123", ""]) {
      await expectViolation(
        prisma.variant.create({ data: { ...variantData(), [field]: id } }),
        constraint,
      );
    }
  });

  test("a location ID must be a location GID", async () => {
    await expectViolation(
      prisma.location.create({
        data: { shopifyLocationId: "123", name: "Shop", active: true },
      }),
      "locations_shopify_location_id_check",
    );
  });

  test.each(["shopifyVariantId", "shopifyInventoryItemId"] as const)(
    "two variants cannot share %s",
    async (field) => {
      const first = await prisma.variant.create({ data: variantData() });
      await expect(
        prisma.variant.create({
          data: { ...variantData(), [field]: first[field] },
        }),
      ).rejects.toMatchObject({ code: "P2002" });
    },
  );

  test("two locations cannot share a Shopify ID", async () => {
    const { shopifyLocationId } = await prisma.location.findUniqueOrThrow({
      where: { id: locationId },
    });
    await expect(
      prisma.location.create({
        data: { shopifyLocationId, name: "Copy", active: true },
      }),
    ).rejects.toMatchObject({ code: "P2002" });
  });

  test("two variants can share a SKU", async () => {
    await prisma.variant.createMany({ data: [variantData(), variantData()] });
  });
});

describe("stock levels", () => {
  const shopifyUpdatedAt = new Date("2026-12-01T00:00:00Z");

  test("available can be negative", async () => {
    const level = await prisma.stockLevel.create({
      data: {
        variantId: await createVariant(),
        locationId,
        available: -3,
        shopifyUpdatedAt,
      },
    });
    expect(level.available).toBe(-3);
  });

  test("a variant has one level per location", async () => {
    const data = {
      variantId: await createVariant(),
      locationId,
      available: 1,
      shopifyUpdatedAt,
    };
    await prisma.stockLevel.create({ data });
    await expect(prisma.stockLevel.create({ data })).rejects.toMatchObject({
      code: "P2002",
    });
  });

  test("the variant and location must exist, and cannot be deleted while in use", async () => {
    const variantId = await createVariant();
    const data = { variantId, locationId, available: 1, shopifyUpdatedAt };
    await expect(
      prisma.stockLevel.create({ data: { ...data, variantId: MISSING_ID } }),
    ).rejects.toMatchObject({ code: "P2003" });
    await expect(
      prisma.stockLevel.create({ data: { ...data, locationId: MISSING_ID } }),
    ).rejects.toMatchObject({ code: "P2003" });

    await prisma.stockLevel.create({ data });
    await expect(
      prisma.variant.delete({ where: { id: variantId } }),
    ).rejects.toMatchObject({ code: "P2003" });
    await expect(
      prisma.location.delete({ where: { id: locationId } }),
    ).rejects.toMatchObject({ code: "P2003" });
  });
});

describe("batches", () => {
  test("a client request ID creates one batch when sent 10 times at once", async () => {
    const clientRequestId = randomUUID();
    const results = await Promise.allSettled(
      Array.from({ length: 10 }, () =>
        prisma.stockBatch.create({
          data: { clientRequestId, createdById: userId },
        }),
      ),
    );
    expect(results.filter(({ status }) => status === "fulfilled")).toHaveLength(1);
    expect(await prisma.stockBatch.count({ where: { clientRequestId } })).toBe(1);
  });

  test("the creator must exist", async () => {
    await expect(
      prisma.stockBatch.create({
        data: { clientRequestId: randomUUID(), createdById: MISSING_ID },
      }),
    ).rejects.toMatchObject({ code: "P2003" });
  });

  test("a user with batches cannot be deleted", async () => {
    const user = await prisma.user.create({
      data: { name: "Bea Batch", email: "batch-owner@example.com" },
    });
    await prisma.stockBatch.create({
      data: { clientRequestId: randomUUID(), createdById: user.id },
    });
    await expect(
      prisma.user.delete({ where: { id: user.id } }),
    ).rejects.toMatchObject({ code: "P2003" });
  });
});

describe("batch lines", () => {
  test.each([0, 1_000_000])("to_quantity accepts %i", async (toQuantity) => {
    await prisma.stockBatchLine.create({
      data: { ...(await lineData()), toQuantity },
    });
  });

  test.each([-1, 1_000_001])("to_quantity refuses %i", async (toQuantity) => {
    await expectViolation(
      prisma.stockBatchLine.create({
        data: { ...(await lineData()), toQuantity },
      }),
      "stock_batch_lines_to_quantity_check",
    );
  });

  test("from_quantity can be negative but not null", async () => {
    const data = { ...(await lineData()), fromQuantity: -4 };
    const line = await prisma.stockBatchLine.create({ data });
    expect(line.fromQuantity).toBe(-4);

    await expect(
      prisma.$executeRaw`UPDATE stock_batch_lines SET from_quantity = NULL WHERE id = ${line.id}::uuid`,
    ).rejects.toThrow("from_quantity");
  });

  test.each<
    [string, Partial<Prisma.StockBatchLineUncheckedCreateInput>, string]
  >([
    ["negative attempts", { attempts: -1 }, "attempts_check"],
    ["applied without an attempt", { status: "applied" }, "attempts_check"],
    [
      "sending without a claim time",
      { status: "sending", attempts: 1 },
      "claim_check",
    ],
    [
      "a claim time on a line that is not sending",
      { status: "pending", claimedAt: new Date() },
      "claim_check",
    ],
    [
      "a conflict without Shopify's number",
      { status: "conflict", attempts: 1 },
      "conflict_check",
    ],
    [
      "a failure without a reason",
      { status: "failed", attempts: 1 },
      "failed_check",
    ],
  ])("refuses %s", async (_name, change, constraint) => {
    await expectViolation(
      prisma.stockBatchLine.create({
        data: { ...(await lineData()), ...change },
      }),
      `stock_batch_lines_${constraint}`,
    );
  });

  test("a batch has one line per variant and location", async () => {
    const data = await lineData();
    await prisma.stockBatchLine.create({ data });
    await expect(prisma.stockBatchLine.create({ data })).rejects.toMatchObject({
      code: "P2002",
    });
  });

  test("two lines cannot share an idempotency key", async () => {
    const idempotencyKey = randomUUID();
    await prisma.stockBatchLine.create({
      data: { ...(await lineData()), idempotencyKey },
    });
    await expect(
      prisma.stockBatchLine.create({
        data: { ...(await lineData()), idempotencyKey },
      }),
    ).rejects.toMatchObject({ code: "P2002" });
  });

  test.each(["batchId", "variantId", "locationId", "resolvesLineId"] as const)(
    "%s must exist",
    async (field) => {
      await expect(
        prisma.stockBatchLine.create({
          data: { ...(await lineData()), [field]: MISSING_ID },
        }),
      ).rejects.toMatchObject({ code: "P2003" });
    },
  );

  test("a conflict is settled by one new line, which is not itself", async () => {
    const conflict = await prisma.stockBatchLine.create({
      data: {
        ...(await lineData()),
        status: "conflict",
        attempts: 1,
        shopifyQuantity: 15,
      },
    });
    await prisma.stockBatchLine.create({
      data: { ...(await lineData()), resolvesLineId: conflict.id },
    });

    await expect(
      prisma.stockBatchLine.create({
        data: { ...(await lineData()), resolvesLineId: conflict.id },
      }),
    ).rejects.toMatchObject({ code: "P2002" });
    const id = randomUUID();
    await expectViolation(
      prisma.stockBatchLine.create({
        data: { ...(await lineData()), id, resolvesLineId: id },
      }),
      "stock_batch_lines_resolves_line_check",
    );
  });
});

test("a webhook ID is recorded once", async () => {
  const data = { webhookId: randomUUID(), topic: "inventory_levels/update" };
  await prisma.webhookReceipt.create({ data });
  await expect(prisma.webhookReceipt.create({ data })).rejects.toMatchObject({
    code: "P2002",
  });
});

describe("sync runs", () => {
  test("one sync per type runs at a time", async () => {
    const results = await Promise.allSettled(
      Array.from({ length: 5 }, () =>
        prisma.syncRun.create({ data: { type: "import" } }),
      ),
    );
    const refused = results.filter((result) => result.status === "rejected");
    expect(refused).toHaveLength(4);
    for (const { reason } of refused) {
      expect(reason).toMatchObject({ code: "P2002" });
    }

    await prisma.syncRun.create({ data: { type: "reconcile" } });

    await prisma.syncRun.updateMany({
      data: { status: "succeeded", finishedAt: new Date() },
    });
    await prisma.syncRun.create({ data: { type: "import" } });
    await prisma.syncRun.updateMany({
      where: { status: "running" },
      data: { status: "failed", finishedAt: new Date(), error: "Stopped" },
    });
  });

  const finishedAt = new Date();

  test.each<[string, Partial<Prisma.SyncRunUncheckedCreateInput>, string]>([
    ["running with a finish time", { finishedAt }, "finished_check"],
    ["succeeded without a finish time", { status: "succeeded" }, "finished_check"],
    [
      "failed without an error",
      { status: "failed", finishedAt },
      "failed_check",
    ],
    ["a negative position", { position: -1 }, "position_check"],
    ["negative rows read", { rowsRead: -1 }, "rows_check"],
    [
      "a claim on an ended run",
      { status: "succeeded", finishedAt, claimId: MISSING_ID },
      "claim_check",
    ],
    ["negative rows changed", { rowsChanged: -1 }, "rows_changed_check"],
    [
      "a numeric bulk operation ID",
      { bulkOperationId: "123" },
      "bulk_operation_id_check",
    ],
  ])("refuses %s", async (_name, change, constraint) => {
    await expectViolation(
      prisma.syncRun.create({ data: { type: "import", ...change } }),
      `sync_runs_${constraint}`,
    );
  });
});

describe("activity events", () => {
  test.each<[string, Partial<Prisma.ActivityEventUncheckedCreateInput>]>([
    ["a user event without a user", { actorId: null }],
    ["a Shopify event with a user", { actorType: "shopify" }],
    ["a system event with a user", { actorType: "system" }],
  ])("refuses %s", async (_name, change) => {
    await expectViolation(
      prisma.activityEvent.create({ data: { ...eventData(), ...change } }),
      "activity_events_actor_check",
    );
  });

  test.each(["shopify", "system"] as const)(
    "%s can be the actor",
    async (actorType) => {
      await prisma.activityEvent.create({
        data: { ...eventData(), actorType, actorId: null },
      });
    },
  );

  test("data must be an object", async () => {
    await expectViolation(
      prisma.activityEvent.create({ data: { ...eventData(), data: [1] } }),
      "activity_events_data_check",
    );
  });

  test("update, upsert, delete and truncate are refused", async () => {
    const { id } = await prisma.activityEvent.create({ data: eventData() });
    const writes = [
      () => prisma.activityEvent.update({ where: { id }, data: { data: {} } }),
      () => prisma.activityEvent.delete({ where: { id } }),
      () => prisma.activityEvent.deleteMany(),
      () => prisma.$executeRaw`TRUNCATE activity_events`,
      () => prisma.$executeRaw`TRUNCATE users CASCADE`,
      () => prisma.$executeRaw`
        INSERT INTO activity_events (id, actor_type, type, entity_type, entity_id)
        VALUES (${id}::uuid, 'system', 'batch_saved', 'stock_batch', ${batchId}::uuid)
        ON CONFLICT (id) DO UPDATE SET actor_type = 'system', actor_id = NULL`,
    ];

    for (const write of writes) {
      await expect(write()).rejects.toThrow("activity_events is insert only");
    }
    expect(await prisma.activityEvent.count({ where: { id } })).toBe(1);
  });

  test("a user with events cannot be deleted or given a new ID", async () => {
    const user = await prisma.user.create({
      data: { name: "Eve Event", email: "event-owner@example.com" },
    });
    const { id } = await prisma.activityEvent.create({
      data: { ...eventData(), actorId: user.id },
    });

    await expect(
      prisma.user.delete({ where: { id: user.id } }),
    ).rejects.toMatchObject({ code: "P2003" });
    await expect(
      prisma.$executeRaw`UPDATE users SET id = gen_random_uuid() WHERE id = ${user.id}::uuid`,
    ).rejects.toThrow("activity_events_actor_id_fkey");
    expect(
      await prisma.activityEvent.findUniqueOrThrow({ where: { id } }),
    ).toMatchObject({ actorId: user.id });
  });

  test("the demo reset can delete, only in the transaction that asks for it", async () => {
    await prisma.activityEvent.create({ data: eventData() });
    const allowReset = (tx: Prisma.TransactionClient) =>
      tx.$queryRaw`SELECT set_config('stockdesk.demo_reset', pg_current_xact_id()::text, true)`;

    await expect(
      prisma.$transaction(async (tx) => {
        await allowReset(tx);
        await tx.activityEvent.updateMany({ data: { data: {} } });
      }),
    ).rejects.toThrow("activity_events is insert only");
    await expect(
      prisma.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT set_config('stockdesk.demo_reset', '1', false)`;
        await tx.activityEvent.deleteMany();
      }),
    ).rejects.toThrow("activity_events is insert only");

    await prisma.$transaction(async (tx) => {
      await allowReset(tx);
      await tx.activityEvent.deleteMany();
    });
    expect(await prisma.activityEvent.count()).toBe(0);

    await prisma.activityEvent.create({ data: eventData() });
    await expect(prisma.activityEvent.deleteMany()).rejects.toThrow(
      "activity_events is insert only",
    );
  });
});
