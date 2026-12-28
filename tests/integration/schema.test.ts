import { randomBytes, randomInt, randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { prisma } from "@/db/client";
import type { Prisma } from "@/db/generated/client";

const MISSING_ID = "00000000-0000-4000-8000-000000000000";

let userId: string;
let batchId: string;
let locationId: string;
let supplierId: string;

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

async function supplierItemData(): Promise<Prisma.SupplierItemUncheckedCreateInput> {
  return { supplierId, variantId: await createVariant(), unitCostMinor: 435 };
}

function rateData(): Prisma.FxRateUncheckedCreateInput {
  return {
    fromCurrency: "USD",
    toCurrency: "THB",
    rate: "35.1234",
    effectiveAt: new Date("2026-12-01T00:00:00Z"),
    enteredById: userId,
  };
}

function orderData(): Prisma.PurchaseOrderUncheckedCreateInput {
  return {
    clientRequestId: randomUUID(),
    supplierId,
    currency: "USD",
    totalMinor: 52200,
    createdById: userId,
  };
}

async function orderLineData(): Promise<Prisma.PurchaseOrderLineUncheckedCreateInput> {
  const order = await prisma.purchaseOrder.create({ data: orderData() });
  return {
    purchaseOrderId: order.id,
    variantId: await createVariant(),
    quantity: 120,
    unitCostMinor: 435,
    lineTotalMinor: 52200,
    suggestion: { suggested: 120 },
  };
}

async function submittedOrder() {
  return prisma.purchaseOrder.create({
    data: {
      ...orderData(),
      status: "submitted",
      submittedAt: new Date(),
      fxSnapshot: {},
      version: 2,
    },
  });
}

async function approvalData(): Promise<Prisma.ApprovalUncheckedCreateInput> {
  const { id, version } = await submittedOrder();
  return {
    purchaseOrderId: id,
    orderVersion: version,
    decision: "approved",
    decidedById: userId,
  };
}

const DAY = 24 * 60 * 60 * 1000;

async function linkData(): Promise<Prisma.SupplierLinkUncheckedCreateInput> {
  const { id } = await submittedOrder();
  const createdAt = new Date();
  return {
    purchaseOrderId: id,
    ...newToken(),
    createdById: userId,
    createdAt,
    expiresAt: new Date(createdAt.getTime() + 7 * DAY),
  };
}

const newToken = () => ({ tokenHash: randomBytes(32).toString("hex") });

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
  const supplier = await prisma.supplier.create({
    data: { name: "Main supplier", currency: "USD" },
  });
  supplierId = supplier.id;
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
    await prisma.syncRun.create({ data: { type: "sales" } });
    await expect(
      prisma.syncRun.create({ data: { type: "sales" } }),
    ).rejects.toMatchObject({ code: "P2002" });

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
    ["a supplier event with a user", { actorType: "supplier" }],
  ])("refuses %s", async (_name, change) => {
    await expectViolation(
      prisma.activityEvent.create({ data: { ...eventData(), ...change } }),
      "activity_events_actor_check",
    );
  });

  test.each(["shopify", "system", "supplier"] as const)(
    "%s can be the actor",
    async (actorType) => {
      await prisma.activityEvent.create({
        data: { ...eventData(), actorType, actorId: null },
      });
    },
  );

  test.each([
    "order_submitted",
    "order_approved",
    "order_rejected",
    "order_sent",
    "order_accepted",
    "order_declined",
    "order_received",
    "order_cancelled",
  ] as const)("an order can have the event %s", async (type) => {
    const order = await prisma.purchaseOrder.create({ data: orderData() });
    await prisma.activityEvent.create({
      data: {
        ...eventData(),
        type,
        entityType: "purchase_order",
        entityId: order.id,
      },
    });
  });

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
      () => prisma.$executeRaw`TRUNCATE activity_events CASCADE`,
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
      await tx.notification.deleteMany();
      await tx.activityEvent.deleteMany();
    });
    expect(await prisma.activityEvent.count()).toBe(0);

    await prisma.activityEvent.create({ data: eventData() });
    await expect(prisma.activityEvent.deleteMany()).rejects.toThrow(
      "activity_events is insert only",
    );
  });
});

describe("suppliers", () => {
  test("the lead time can be empty or 0, not negative", async () => {
    const data = { name: "Lead time", currency: "THB" } as const;
    const supplier = await prisma.supplier.create({ data });
    expect(supplier.leadTimeDays).toBeNull();
    await prisma.supplier.update({
      where: { id: supplier.id },
      data: { leadTimeDays: 0 },
    });
    await expectViolation(
      prisma.supplier.update({
        where: { id: supplier.id },
        data: { leadTimeDays: -1 },
      }),
      "suppliers_lead_time_days_check",
    );
  });

  test("two suppliers cannot share a name", async () => {
    await expect(
      prisma.supplier.create({
        data: { name: "Main supplier", currency: "GBP" },
      }),
    ).rejects.toMatchObject({ code: "P2002" });
  });

  test("a currency other than USD, GBP and THB is refused", async () => {
    await expect(
      prisma.$executeRaw`INSERT INTO suppliers (name, currency) VALUES ('Euro', 'EUR')`,
    ).rejects.toThrow("invalid input value for enum currency");
  });
});

describe("supplier items", () => {
  test("the defaults are no carton size, no minimum and not preferred", async () => {
    const item = await prisma.supplierItem.create({
      data: { ...(await supplierItemData()), unitCostMinor: 0 },
    });
    expect(item).toMatchObject({
      cartonSize: null,
      minimumOrder: 0,
      preferred: false,
    });
  });

  test.each<[string, Partial<Prisma.SupplierItemUncheckedCreateInput>, string]>(
    [
      ["a negative cost", { unitCostMinor: -1 }, "unit_cost_minor_check"],
      ["a carton size of 0", { cartonSize: 0 }, "carton_size_check"],
      ["a negative minimum", { minimumOrder: -1 }, "minimum_order_check"],
    ],
  )("refuses %s", async (_name, change, constraint) => {
    await expectViolation(
      prisma.supplierItem.create({
        data: { ...(await supplierItemData()), ...change },
      }),
      `supplier_items_${constraint}`,
    );
  });

  test("a supplier lists a variant once", async () => {
    const data = await supplierItemData();
    await prisma.supplierItem.create({ data });
    await expect(prisma.supplierItem.create({ data })).rejects.toMatchObject({
      code: "P2002",
    });
  });

  test("a variant has one preferred supplier when 5 are set at once", async () => {
    const variantId = await createVariant();
    const suppliers = await prisma.supplier.createManyAndReturn({
      data: Array.from({ length: 5 }, () => ({
        name: `Supplier ${randomUUID()}`,
        currency: "USD" as const,
      })),
    });
    const results = await Promise.allSettled(
      suppliers.map(({ id }) =>
        prisma.supplierItem.create({
          data: {
            supplierId: id,
            variantId,
            unitCostMinor: 1,
            preferred: true,
          },
        }),
      ),
    );
    const refused = results.filter((result) => result.status === "rejected");
    expect(refused).toHaveLength(4);
    for (const { reason } of refused) {
      expect(reason).toMatchObject({ code: "P2002" });
    }
    await prisma.supplierItem.create({
      data: { supplierId, variantId, unitCostMinor: 1 },
    });
  });

  test.each(["supplierId", "variantId"] as const)(
    "%s must exist",
    async (field) => {
      await expect(
        prisma.supplierItem.create({
          data: { ...(await supplierItemData()), [field]: MISSING_ID },
        }),
      ).rejects.toMatchObject({ code: "P2003" });
    },
  );

  test("items go away with their supplier, and keep their variant", async () => {
    const supplier = await prisma.supplier.create({
      data: { name: "Short lived", currency: "USD" },
    });
    const { id, variantId } = await prisma.supplierItem.create({
      data: { ...(await supplierItemData()), supplierId: supplier.id },
    });
    await expect(
      prisma.variant.delete({ where: { id: variantId } }),
    ).rejects.toMatchObject({ code: "P2003" });
    await prisma.supplier.delete({ where: { id: supplier.id } });
    expect(await prisma.supplierItem.count({ where: { id } })).toBe(0);
  });
});

describe("reorder settings", () => {
  test("a variant has one row, with 0 safety stock and 30 days by default", async () => {
    const data = { variantId: await createVariant() };
    expect(await prisma.reorderSetting.create({ data })).toEqual({
      ...data,
      safetyStock: 0,
      coverDays: 30,
    });
    await expect(prisma.reorderSetting.create({ data })).rejects.toMatchObject({
      code: "P2002",
    });
  });

  test.each([
    ["safetyStock", "reorder_settings_safety_stock_check"],
    ["coverDays", "reorder_settings_cover_days_check"],
  ])("%s cannot be negative", async (field, constraint) => {
    const variantId = await createVariant();
    await expectViolation(
      prisma.reorderSetting.create({ data: { variantId, [field]: -1 } }),
      constraint,
    );
  });

  test("the variant must exist, and cannot be deleted while in use", async () => {
    await expect(
      prisma.reorderSetting.create({ data: { variantId: MISSING_ID } }),
    ).rejects.toMatchObject({ code: "P2003" });
    const variantId = await createVariant();
    await prisma.reorderSetting.create({ data: { variantId } });
    await expect(
      prisma.variant.delete({ where: { id: variantId } }),
    ).rejects.toMatchObject({ code: "P2003" });
  });
});

describe("daily sales", () => {
  const salesDate = new Date("2026-12-01");

  test("a variant has one row per day", async () => {
    const data = { variantId: await createVariant(), salesDate, units: 0 };
    expect(await prisma.dailySale.create({ data })).toEqual(data);
    await expect(
      prisma.dailySale.create({
        data: { ...data, salesDate: new Date("2026-12-01T15:00:00Z") },
      }),
    ).rejects.toMatchObject({ code: "P2002" });
  });

  test("units cannot be negative", async () => {
    await expectViolation(
      prisma.dailySale.create({
        data: { variantId: await createVariant(), salesDate, units: -1 },
      }),
      "daily_sales_units_check",
    );
  });

  test("the variant must exist, and cannot be deleted while in use", async () => {
    await expect(
      prisma.dailySale.create({
        data: { variantId: MISSING_ID, salesDate, units: 1 },
      }),
    ).rejects.toMatchObject({ code: "P2003" });
    const variantId = await createVariant();
    await prisma.dailySale.create({ data: { variantId, salesDate, units: 1 } });
    await expect(
      prisma.variant.delete({ where: { id: variantId } }),
    ).rejects.toMatchObject({ code: "P2003" });
  });
});

describe("exchange rates", () => {
  test.each<[string, Partial<Prisma.FxRateUncheckedCreateInput>, string]>([
    ["a rate of 0", { rate: 0 }, "rate_check"],
    ["a negative rate", { rate: -1 }, "rate_check"],
    ["a pair of one currency", { toCurrency: "USD" }, "currencies_check"],
  ])("refuses %s", async (_name, change, constraint) => {
    await expectViolation(
      prisma.fxRate.create({ data: { ...rateData(), ...change } }),
      `fx_rates_${constraint}`,
    );
  });

  test("refuses NaN", async () => {
    await expectViolation(
      prisma.$executeRaw`
        INSERT INTO fx_rates (from_currency, to_currency, rate, effective_at, entered_by)
        VALUES ('USD', 'THB', 'NaN', now(), ${userId}::uuid)`,
      "fx_rates_rate_check",
    );
  });

  test("update, upsert, delete and truncate are refused", async () => {
    const { id } = await prisma.fxRate.create({ data: rateData() });
    const writes = [
      () => prisma.fxRate.update({ where: { id }, data: { rate: 1 } }),
      () => prisma.fxRate.delete({ where: { id } }),
      () => prisma.fxRate.deleteMany(),
      () => prisma.$executeRaw`TRUNCATE fx_rates`,
      () => prisma.$executeRaw`
        INSERT INTO fx_rates (id, from_currency, to_currency, rate, effective_at, entered_by)
        VALUES (${id}::uuid, 'USD', 'THB', 1, now(), ${userId}::uuid)
        ON CONFLICT (id) DO UPDATE SET rate = 1`,
    ];

    for (const write of writes) {
      await expect(write()).rejects.toThrow("fx_rates is insert only");
    }
    const saved = await prisma.fxRate.findUniqueOrThrow({ where: { id } });
    expect(saved.rate.toString()).toBe("35.1234");
  });

  test("the user must exist, and cannot be deleted or given a new ID", async () => {
    await expect(
      prisma.fxRate.create({ data: { ...rateData(), enteredById: MISSING_ID } }),
    ).rejects.toMatchObject({ code: "P2003" });
    const user = await prisma.user.create({
      data: { name: "Rae Rate", email: "rate-owner@example.com" },
    });
    await prisma.fxRate.create({ data: { ...rateData(), enteredById: user.id } });
    await expect(
      prisma.user.delete({ where: { id: user.id } }),
    ).rejects.toMatchObject({ code: "P2003" });
    await expect(
      prisma.$executeRaw`UPDATE users SET id = gen_random_uuid() WHERE id = ${user.id}::uuid`,
    ).rejects.toThrow("fx_rates_entered_by_fkey");
  });
});

describe("purchase orders", () => {
  test("a new order is a numbered draft without freight, duty or rates", async () => {
    const order = await prisma.purchaseOrder.create({ data: orderData() });
    expect(order).toMatchObject({
      status: "draft",
      freightMinor: BigInt(0),
      fxSnapshot: null,
      submittedAt: null,
      version: 1,
    });
    expect(order.number).toMatch(/^PO-[0-9]{4}$/);
    expect(order.dutyRate.toString()).toBe("0");
  });

  test("numbers continue past 9999 without being cut off", async () => {
    await prisma.$queryRaw`SELECT setval('purchase_order_number_seq', 9998)`;
    const numbers: string[] = [];
    for (let count = 0; count < 3; count += 1) {
      const order = await prisma.purchaseOrder.create({ data: orderData() });
      numbers.push(order.number);
    }
    expect(numbers).toEqual(["PO-9999", "PO-10000", "PO-10001"]);
  });

  test("two orders cannot share a number", async () => {
    const { number } = await prisma.purchaseOrder.create({ data: orderData() });
    await expect(
      prisma.purchaseOrder.create({ data: { ...orderData(), number } }),
    ).rejects.toMatchObject({ code: "P2002" });
  });

  test("a client request creates one order per supplier when sent 10 times at once", async () => {
    const data = orderData();
    const results = await Promise.allSettled(
      Array.from({ length: 10 }, () => prisma.purchaseOrder.create({ data })),
    );
    expect(results.filter(({ status }) => status === "fulfilled")).toHaveLength(1);

    const other = await prisma.supplier.create({
      data: { name: "Second supplier", currency: "GBP" },
    });
    await prisma.purchaseOrder.create({
      data: { ...data, supplierId: other.id, currency: "GBP" },
    });
    const { clientRequestId } = data;
    expect(await prisma.purchaseOrder.count({ where: { clientRequestId } })).toBe(2);
  });

  test("a duty rate of 1 fits", async () => {
    const order = await prisma.purchaseOrder.create({
      data: { ...orderData(), dutyRate: 1 },
    });
    expect(order.dutyRate.toString()).toBe("1");
  });

  const submittedAt = new Date();
  const fxSnapshot = { THB: "35.1234" };

  test.each<[string, Partial<Prisma.PurchaseOrderUncheckedCreateInput>, string]>(
    [
      ["negative freight", { freightMinor: -1 }, "freight_minor_check"],
      ["a negative duty rate", { dutyRate: "-0.01" }, "duty_rate_check"],
      ["a duty rate above 1", { dutyRate: "1.000001" }, "duty_rate_check"],
      ["a negative total", { totalMinor: -1 }, "total_minor_check"],
      [
        "rates that are not an object",
        { status: "submitted", submittedAt, fxSnapshot: [1] },
        "fx_snapshot_check",
      ],
      ["a draft with rates", { fxSnapshot }, "draft_check"],
      [
        "a submitted order without rates",
        { status: "submitted", submittedAt },
        "submitted_check",
      ],
      [
        "a submitted order without a time",
        { status: "submitted", fxSnapshot },
        "submitted_check",
      ],
    ],
  )("refuses %s", async (_name, change, constraint) => {
    await expectViolation(
      prisma.purchaseOrder.create({ data: { ...orderData(), ...change } }),
      `purchase_orders_${constraint}`,
    );
  });

  test("a submitted order can have no known rates, and a draft can be cancelled", async () => {
    await prisma.purchaseOrder.create({
      data: { ...orderData(), status: "submitted", submittedAt, fxSnapshot: {} },
    });
    await prisma.purchaseOrder.create({
      data: { ...orderData(), status: "cancelled" },
    });
  });

  test.each(["supplierId", "createdById"] as const)(
    "%s must exist",
    async (field) => {
      await expect(
        prisma.purchaseOrder.create({
          data: { ...orderData(), [field]: MISSING_ID },
        }),
      ).rejects.toMatchObject({ code: "P2003" });
    },
  );

  test("the supplier and the creator cannot be deleted", async () => {
    const supplier = await prisma.supplier.create({
      data: { name: "Ordered from", currency: "USD" },
    });
    const user = await prisma.user.create({
      data: { name: "Olly Order", email: "order-owner@example.com" },
    });
    await prisma.purchaseOrder.create({
      data: { ...orderData(), supplierId: supplier.id, createdById: user.id },
    });
    await expect(
      prisma.supplier.delete({ where: { id: supplier.id } }),
    ).rejects.toMatchObject({ code: "P2003" });
    await expect(
      prisma.user.delete({ where: { id: user.id } }),
    ).rejects.toMatchObject({ code: "P2003" });
  });
});

describe("purchase order lines", () => {
  test.each<
    [string, Partial<Prisma.PurchaseOrderLineUncheckedCreateInput>, string]
  >([
    ["a quantity of 0", { quantity: 0, lineTotalMinor: 0 }, "quantity_check"],
    [
      "a negative cost",
      { unitCostMinor: -1, lineTotalMinor: -120 },
      "unit_cost_minor_check",
    ],
    [
      "a total that is not quantity times cost",
      { lineTotalMinor: 52201 },
      "line_total_minor_check",
    ],
    [
      "a negative freight share",
      { freightShareMinor: -1 },
      "freight_share_minor_check",
    ],
    ["negative duty", { dutyMinor: -1 }, "duty_minor_check"],
    ["a suggestion that is not an object", { suggestion: 120 }, "suggestion_check"],
  ])("refuses %s", async (_name, change, constraint) => {
    await expectViolation(
      prisma.purchaseOrderLine.create({
        data: { ...(await orderLineData()), ...change },
      }),
      `purchase_order_lines_${constraint}`,
    );
  });

  test("an order has one line per variant", async () => {
    const data = await orderLineData();
    await prisma.purchaseOrderLine.create({ data });
    await expect(
      prisma.purchaseOrderLine.create({ data }),
    ).rejects.toMatchObject({ code: "P2002" });
  });

  test.each(["purchaseOrderId", "variantId"] as const)(
    "%s must exist",
    async (field) => {
      await expect(
        prisma.purchaseOrderLine.create({
          data: { ...(await orderLineData()), [field]: MISSING_ID },
        }),
      ).rejects.toMatchObject({ code: "P2003" });
    },
  );

  test("lines go away with their order, and keep their variant", async () => {
    const { id, purchaseOrderId, variantId } =
      await prisma.purchaseOrderLine.create({ data: await orderLineData() });
    await expect(
      prisma.variant.delete({ where: { id: variantId } }),
    ).rejects.toMatchObject({ code: "P2003" });
    await prisma.purchaseOrder.delete({ where: { id: purchaseOrderId } });
    expect(await prisma.purchaseOrderLine.count({ where: { id } })).toBe(0);
  });
});

describe("approvals", () => {
  test("a submission is decided once when 10 managers decide at once", async () => {
    const data = await approvalData();
    const results = await Promise.allSettled(
      Array.from({ length: 10 }, (_, index) =>
        prisma.approval.create({
          data:
            index % 2 === 0
              ? data
              : { ...data, decision: "rejected", note: "Too many" },
        }),
      ),
    );
    const refused = results.filter((result) => result.status === "rejected");
    expect(refused).toHaveLength(9);
    for (const { reason } of refused) {
      expect(reason).toMatchObject({ code: "P2002" });
    }
  });

  test("a rejected order can be decided again after a new submission", async () => {
    const data = await approvalData();
    await prisma.approval.create({
      data: { ...data, decision: "rejected", note: "Too many" },
    });
    await prisma.approval.create({
      data: { ...data, orderVersion: data.orderVersion + 2 },
    });
  });

  test.each<[string, Partial<Prisma.ApprovalUncheckedCreateInput>, string]>([
    ["a rejection without a note", { decision: "rejected" }, "note_check"],
    [
      "a rejection with an empty note",
      { decision: "rejected", note: "" },
      "note_check",
    ],
    [
      "a rejection with a blank note",
      { decision: "rejected", note: " \n\t" },
      "note_check",
    ],
    ["an order version of 0", { orderVersion: 0 }, "order_version_check"],
  ])("refuses %s", async (_name, change, constraint) => {
    await expectViolation(
      prisma.approval.create({ data: { ...(await approvalData()), ...change } }),
      `approvals_${constraint}`,
    );
  });

  test("an approval can have a note", async () => {
    await prisma.approval.create({
      data: { ...(await approvalData()), note: "Order more next time" },
    });
  });

  test("update, upsert, delete and truncate are refused", async () => {
    const data = await approvalData();
    const { id } = await prisma.approval.create({ data });
    const writes = [
      () => prisma.approval.update({ where: { id }, data: { note: "Changed" } }),
      () => prisma.approval.delete({ where: { id } }),
      () => prisma.approval.deleteMany(),
      () => prisma.$executeRaw`TRUNCATE approvals`,
      () => prisma.$executeRaw`
        INSERT INTO approvals (id, purchase_order_id, order_version, decision, decided_by)
        VALUES (${id}::uuid, ${data.purchaseOrderId}::uuid, 9, 'approved', ${userId}::uuid)
        ON CONFLICT (id) DO UPDATE SET order_version = 9`,
    ];

    for (const write of writes) {
      await expect(write()).rejects.toThrow("approvals is insert only");
    }
    expect(
      await prisma.approval.findUniqueOrThrow({ where: { id } }),
    ).toMatchObject({ orderVersion: data.orderVersion, note: null });
  });

  test.each(["purchaseOrderId", "decidedById"] as const)(
    "%s must exist",
    async (field) => {
      await expect(
        prisma.approval.create({
          data: { ...(await approvalData()), [field]: MISSING_ID },
        }),
      ).rejects.toMatchObject({ code: "P2003" });
    },
  );

  test("the order and the manager cannot be deleted", async () => {
    const user = await prisma.user.create({
      data: { name: "Ann Approver", email: "approver@example.com" },
    });
    const data = { ...(await approvalData()), decidedById: user.id };
    await prisma.approval.create({ data });
    await expect(
      prisma.purchaseOrder.delete({ where: { id: data.purchaseOrderId } }),
    ).rejects.toMatchObject({ code: "P2003" });
    await expect(
      prisma.user.delete({ where: { id: user.id } }),
    ).rejects.toMatchObject({ code: "P2003" });
  });
});

describe("supplier links", () => {
  test("two links cannot share a token", async () => {
    const data = await linkData();
    await prisma.supplierLink.create({ data });
    await expect(
      prisma.supplierLink.create({
        data: { ...(await linkData()), tokenHash: data.tokenHash },
      }),
    ).rejects.toMatchObject({ code: "P2002" });
  });

  test("an order has one open link when 5 are created at once", async () => {
    const data = await linkData();
    const results = await Promise.allSettled(
      Array.from({ length: 5 }, () =>
        prisma.supplierLink.create({ data: { ...data, ...newToken() } }),
      ),
    );
    const refused = results.filter((result) => result.status === "rejected");
    expect(refused).toHaveLength(4);
    for (const { reason } of refused) {
      expect(reason).toMatchObject({ code: "P2002" });
    }
  });

  test("a new link needs the old one revoked, even when it has expired", async () => {
    const data = await linkData();
    const { id } = await prisma.supplierLink.create({
      data: {
        ...data,
        createdAt: new Date(Date.now() - 8 * DAY),
        expiresAt: new Date(Date.now() - DAY),
      },
    });
    const next = { ...data, ...newToken() };
    await expect(
      prisma.supplierLink.create({ data: next }),
    ).rejects.toMatchObject({ code: "P2002" });

    await prisma.$transaction([
      prisma.supplierLink.update({
        where: { id },
        data: { revokedAt: new Date() },
      }),
      prisma.supplierLink.create({ data: next }),
    ]);
  });

  test("an order gets one reply", async () => {
    const data = await linkData();
    const reply = { respondedAt: new Date(), reply: "accepted" } as const;
    await prisma.supplierLink.create({ data: { ...data, ...reply } });
    await expect(
      prisma.supplierLink.create({
        data: { ...data, ...newToken(), ...reply },
      }),
    ).rejects.toMatchObject({ code: "P2002" });
  });

  const respondedAt = new Date();

  test.each<[string, Partial<Prisma.SupplierLinkUncheckedCreateInput>, string]>(
    [
      ["a short hash", { tokenHash: "ab12" }, "token_hash_check"],
      ["a hash that is too long", { tokenHash: "a".repeat(65) }, "token_hash_check"],
      ["a hash that is not hex", { tokenHash: "g".repeat(64) }, "token_hash_check"],
      ["a hash in capitals", { tokenHash: "A".repeat(64) }, "token_hash_check"],
      ["an expiry in the past", { expiresAt: new Date(0) }, "expires_at_check"],
      ["a reply without a time", { reply: "accepted" }, "reply_check"],
      ["a reply time without a reply", { respondedAt }, "reply_check"],
      [
        "a decline without a reason",
        { respondedAt, reply: "declined" },
        "decline_reason_check",
      ],
      [
        "a decline with a blank reason",
        { respondedAt, reply: "declined", declineReason: " \n" },
        "decline_reason_check",
      ],
      [
        "a reason on an accepted order",
        { respondedAt, reply: "accepted", declineReason: "No stock" },
        "decline_reason_check",
      ],
      [
        "a reason without a reply",
        { declineReason: "No stock" },
        "decline_reason_check",
      ],
    ],
  )("refuses %s", async (_name, change, constraint) => {
    await expectViolation(
      prisma.supplierLink.create({
        data: { ...(await linkData()), ...change },
      }),
      `supplier_links_${constraint}`,
    );
  });

  test("an expired or revoked link cannot be answered", async () => {
    const answer = { respondedAt: new Date(), reply: "accepted" } as const;
    const past = new Date(Date.now() - DAY);
    const createdAt = new Date(Date.now() - 2 * DAY);
    const expired = await prisma.supplierLink.create({
      data: { ...(await linkData()), createdAt, expiresAt: past },
    });
    const revoked = await prisma.supplierLink.create({
      data: { ...(await linkData()), createdAt, revokedAt: past },
    });
    for (const { id } of [expired, revoked]) {
      await expectViolation(
        prisma.supplierLink.update({ where: { id }, data: answer }),
        "supplier_links_reply_time_check",
      );
    }
  });

  test("an answered link can be revoked later", async () => {
    const { id } = await prisma.supplierLink.create({
      data: {
        ...(await linkData()),
        respondedAt: new Date(),
        reply: "declined",
        declineReason: "No stock",
      },
    });
    await prisma.supplierLink.update({
      where: { id },
      data: { revokedAt: new Date(Date.now() + 1000) },
    });
  });

  test.each(["purchaseOrderId", "createdById"] as const)(
    "%s must exist",
    async (field) => {
      await expect(
        prisma.supplierLink.create({
          data: { ...(await linkData()), [field]: MISSING_ID },
        }),
      ).rejects.toMatchObject({ code: "P2003" });
    },
  );

  test("the order and the creator cannot be deleted", async () => {
    const user = await prisma.user.create({
      data: { name: "Lee Link", email: "link-owner@example.com" },
    });
    const data = { ...(await linkData()), createdById: user.id };
    await prisma.supplierLink.create({ data });
    await expect(
      prisma.purchaseOrder.delete({ where: { id: data.purchaseOrderId } }),
    ).rejects.toMatchObject({ code: "P2003" });
    await expect(
      prisma.user.delete({ where: { id: user.id } }),
    ).rejects.toMatchObject({ code: "P2003" });
  });
});

describe("notifications", () => {
  async function notificationData() {
    const event = await prisma.activityEvent.create({
      data: { ...eventData(), type: "batch_finished_with_conflicts" },
    });
    return { userId, eventId: event.id };
  }

  test("a user is told once about an event, and starts unread", async () => {
    const data = await notificationData();
    const notification = await prisma.notification.create({ data });
    expect(notification.readAt).toBeNull();
    await expect(prisma.notification.create({ data })).rejects.toMatchObject({
      code: "P2002",
    });
  });

  test.each(["userId", "eventId"] as const)("%s must exist", async (field) => {
    await expect(
      prisma.notification.create({
        data: { ...(await notificationData()), [field]: MISSING_ID },
      }),
    ).rejects.toMatchObject({ code: "P2003" });
  });

  test("notifications go away with their user, and keep their event", async () => {
    const user = await prisma.user.create({
      data: { name: "Nat Notified", email: "notified@example.com" },
    });
    const { eventId } = await notificationData();
    const { id } = await prisma.notification.create({
      data: { userId: user.id, eventId },
    });
    await prisma.user.delete({ where: { id: user.id } });
    expect(await prisma.notification.count({ where: { id } })).toBe(0);
    expect(await prisma.activityEvent.count({ where: { id: eventId } })).toBe(1);
  });
});
