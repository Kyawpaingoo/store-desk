import { randomUUID } from "node:crypto";
import { beforeEach, expect, test } from "vitest";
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
