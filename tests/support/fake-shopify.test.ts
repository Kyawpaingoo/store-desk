import { randomUUID } from "node:crypto";
import { beforeEach, describe, expect, test } from "vitest";
import { FakeShopify } from "./fake-shopify";

const position = {
  inventoryItemId: "gid://shopify/InventoryItem/1",
  locationId: "gid://shopify/Location/2",
};
const at = new Date("2026-12-27T12:00:00Z");

let shopify: FakeShopify;
beforeEach(() => {
  shopify = new FakeShopify([{ ...position, available: 12 }], () => at);
});

const change = (quantity = 20, changeFromQuantity = 12) => ({
  ...position,
  quantity,
  changeFromQuantity,
  idempotencyKey: randomUUID(),
});
const available = async () => (await shopify.readStock(position))?.available;

test("a change is applied and can be read back", async () => {
  expect(await shopify.setStock(change())).toEqual({
    status: "applied",
    changedAt: new Date(at.getTime() - 3000),
  });
  expect(await shopify.readStock(position)).toEqual({
    available: 20,
    updatedAt: at,
  });
});

test("a number that changed in Shopify is kept", async () => {
  shopify.changeInShopify(position, 15);

  expect(await shopify.setStock(change())).toEqual({ status: "stale" });
  expect(await available()).toBe(15);
});

test("a repeated key returns the first result and changes nothing", async () => {
  const input = change();
  const first = await shopify.setStock(input);
  shopify.changeInShopify(position, 12);

  expect(await shopify.setStock(input)).toEqual(first);
  expect(await available()).toBe(12);
  expect(shopify.appliedCount).toBe(1);
});

test("a repeated key with other input is refused", async () => {
  const input = change();
  await shopify.setStock(input);

  expect(await shopify.setStock({ ...input, quantity: 30 })).toEqual({
    status: "rejected",
    code: "IDEMPOTENCY_KEY_PARAMETER_MISMATCH",
  });
  expect(await available()).toBe(20);
});

test("after a timeout before applying, the same key applies the change", async () => {
  shopify.failNextWrite("timeout_before_applying");
  const input = change();

  expect(await shopify.setStock(input)).toEqual({
    status: "unknown",
    reason: "timeout",
  });
  expect(await available()).toBe(12);
  expect(await shopify.setStock(input)).toMatchObject({ status: "applied" });
});

test("after a timeout that applied, the same key does not apply it again", async () => {
  shopify.failNextWrite("timeout_after_applying");
  const input = change();

  expect(await shopify.setStock(input)).toEqual({
    status: "unknown",
    reason: "timeout",
  });
  expect(await available()).toBe(20);
  expect(await shopify.setStock(input)).toMatchObject({ status: "applied" });
  expect(shopify.appliedCount).toBe(1);
  expect(shopify.writes).toHaveLength(2);
});

test("after a refused attempt, only the same key protects the newer stock", async () => {
  shopify.failNextWrite("timeout_after_applying", { notRun: "ACCESS_DENIED" });
  const input = change();
  await shopify.setStock(input);
  shopify.changeInShopify(position, 12);

  expect(await shopify.setStock(input)).toEqual({
    status: "not_run",
    code: "ACCESS_DENIED",
  });
  expect(await shopify.setStock(input)).toMatchObject({ status: "applied" });
  expect(await available()).toBe(12);

  await shopify.setStock({ ...input, idempotencyKey: randomUUID() });
  expect(await available()).toBe(20);
});

test("a refused attempt does not store its key", async () => {
  shopify.failNextWrite({ notRun: "TOKEN_REFUSED" });
  const input = change();
  await shopify.setStock(input);

  expect(await shopify.setStock(input)).toMatchObject({ status: "applied" });
  expect(await available()).toBe(20);
});

test("a rejection, throttling and a running request change nothing", async () => {
  shopify.failNextWrite(
    { rejected: "NON_MUTABLE_INVENTORY_ITEM" },
    "throttled",
    "concurrent_request",
  );

  expect(await shopify.setStock(change())).toEqual({
    status: "rejected",
    code: "NON_MUTABLE_INVENTORY_ITEM",
  });
  expect(await shopify.setStock(change())).toEqual({
    status: "unknown",
    reason: "throttled",
  });
  expect(await shopify.setStock(change())).toEqual({
    status: "unknown",
    reason: "concurrent_request",
  });
  expect(await available()).toBe(12);
});

test("an item without stock at the location has no number and is refused", async () => {
  const elsewhere = { ...position, locationId: "gid://shopify/Location/3" };

  expect(await shopify.readStock(elsewhere)).toBeNull();
  expect(
    await shopify.setStock({ ...change(), ...elsewhere }),
  ).toMatchObject({ status: "rejected" });
});

test("invalid input is refused like the real client does", async () => {
  await expect(
    shopify.setStock({ ...change(), changeFromQuantity: null as never }),
  ).rejects.toThrow("Invalid stock change: changeFromQuantity");
  expect(shopify.writes).toHaveLength(0);
});

describe("import", () => {
  const runId = randomUUID();
  const operationId = "gid://shopify/BulkOperation/1";
  const started = { status: "started", operationId };

  beforeEach(() => {
    shopify = new FakeShopify([], () => at);
    shopify.addLocations(
      { id: "gid://shopify/Location/1", name: "Warehouse", active: true },
      { id: "gid://shopify/Location/2", name: "Shop", active: true },
    );
  });

  test("a large file takes several chunks and loses nothing", async () => {
    shopify.fillCatalog(700);
    await shopify.startImport(runId);

    const counts: number[] = [];
    const variants = new Set<string>();
    let position = 0;
    for (let done = false; !done; ) {
      const chunk = await shopify.readImportChunk(operationId, position);
      if (chunk.status !== "read") throw new Error(chunk.status);
      chunk.variants.forEach(({ variantId }) => variants.add(variantId));
      expect(chunk.levels.every((level) => variants.has(level.variantId))).toBe(true);
      counts.push(chunk.variants.length + chunk.levels.length);
      ({ position, done } = chunk);
    }

    expect(counts).toEqual([500, 500, 500, 500, 100]);
    expect(variants.size).toBe(700);
  });

  test("the file holds the numbers from the start of the query", async () => {
    shopify.fillCatalog(1);
    await shopify.startImport(runId);
    const item = "gid://shopify/InventoryItem/1";
    shopify.changeInShopify(
      { inventoryItemId: item, locationId: "gid://shopify/Location/1" },
      99,
    );

    expect(await shopify.readImportChunk(operationId, 0)).toMatchObject({
      levels: [{ available: 1 }, { available: 2 }],
    });
  });

  test("a repeated start runs one query, also after a lost answer", async () => {
    shopify.failNextStart("timeout_before_starting", "timeout_after_starting");
    const lost = { status: "unknown", reason: "timeout" };

    expect(await shopify.startImport(runId)).toEqual(lost);
    expect(shopify.startedImports).toBe(0);
    expect(await shopify.startImport(runId)).toEqual(lost);
    expect(await shopify.startImport(runId)).toEqual(started);
    expect(await shopify.startImport(runId)).toEqual(started);
    expect(shopify.startedImports).toBe(1);
  });

  test("a slow query runs before it completes", async () => {
    shopify.planNextImport({ runningReads: 2 });
    await shopify.startImport(runId);

    const running = { status: "running" };
    expect(await shopify.readImportStatus(operationId)).toMatchObject(running);
    expect(await shopify.readImportChunk(operationId, 0)).toMatchObject(running);
    expect(await shopify.readImportStatus(operationId)).toMatchObject({
      status: "completed",
      rowCount: 0,
    });
    expect(await shopify.readImportChunk(operationId, 0)).toMatchObject({
      status: "read",
      done: true,
    });
  });

  test.each([
    [{ failed: "TIMEOUT" }, { status: "failed", code: "TIMEOUT" }],
    ["cancelled" as const, { status: "cancelled" }],
    ["expired" as const, { status: "expired" }],
  ])("a query can end as %j", async (end, status) => {
    shopify.planNextImport({ end });
    await shopify.startImport(runId);

    expect(await shopify.readImportStatus(operationId)).toEqual(status);
    expect(await shopify.readImportChunk(operationId, 0)).toEqual(status);
  });

  test("a start can be refused, and an unknown query is not found", async () => {
    shopify.failNextStart("busy", "access_denied");

    expect(await shopify.startImport(runId)).toEqual({ status: "busy" });
    expect(await shopify.startImport(runId)).toMatchObject({
      status: "access_denied",
    });
    expect(await shopify.readImportStatus(operationId)).toEqual({
      status: "not_found",
    });
  });

  test("a failed chunk can be read again", async () => {
    shopify.fillCatalog(1);
    await shopify.startImport(runId);
    shopify.failNextChunk("timeout");

    await expect(shopify.readImportChunk(operationId, 0)).rejects.toMatchObject({
      reason: "timeout",
    });
    expect(await shopify.readImportChunk(operationId, 0)).toMatchObject({
      done: true,
    });
  });
});

describe("orders", () => {
  const range = {
    from: new Date("2026-12-01T00:00:00Z"),
    to: new Date("2026-12-02T00:00:00Z"),
  };
  const order = (createdAt: string, units = 1) => ({
    createdAt: new Date(createdAt),
    cancelled: false,
    lines: [{ variantId: "gid://shopify/ProductVariant/1", units }],
  });

  test("the orders in the range are returned, oldest first", async () => {
    const [first, last] = [
      order("2026-12-01T00:00:00Z"),
      order("2026-12-01T23:59:59Z"),
    ];
    shopify.setOrders(last, first, order("2026-12-02T00:00:00Z"));

    expect(await shopify.readOrders(range)).toEqual([first, last]);
  });

  test("setting the orders again replaces them", async () => {
    shopify.setOrders(order("2026-12-01T10:00:00Z", 5));
    shopify.setOrders(order("2026-12-01T10:00:00Z", 2));

    expect(await shopify.readOrders(range)).toEqual([
      order("2026-12-01T10:00:00Z", 2),
    ]);
  });

  test("a read can be refused or fail once", async () => {
    shopify.failNextOrderRead("ORDERS_SCOPE_MISSING", "timeout");

    await expect(shopify.readOrders(range)).rejects.toMatchObject({
      code: "ORDERS_SCOPE_MISSING",
      reason: null,
    });
    await expect(shopify.readOrders(range)).rejects.toMatchObject({
      reason: "timeout",
    });
    expect(await shopify.readOrders(range)).toEqual([]);
  });
});
