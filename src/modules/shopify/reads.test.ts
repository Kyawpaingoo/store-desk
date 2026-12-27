import { afterEach, expect, test, vi } from "vitest";
import { config, json, stubShopify } from "../../../tests/support/shopify-http";
import { findVariantsBySku } from "./catalog-read";
import { readStockAtLocation, readStockOfItems } from "./inventory-read";
import { readShop } from "./shop-read";
import { createTransport } from "./transport";

const position = {
  inventoryItemId: "gid://shopify/InventoryItem/1",
  locationId: "gid://shopify/Location/2",
};

afterEach(() => vi.unstubAllGlobals());

function answerWith(data: unknown) {
  const { calls } = stubShopify([() => json({ data })]);
  return { calls, send: createTransport(config) };
}

test("the shop, its scopes and the served version are read", async () => {
  const { send } = answerWith({
    shop: { name: "Store", ianaTimezone: "Asia/Bangkok" },
    currentAppInstallation: { accessScopes: [{ handle: "read_products" }] },
  });

  expect(await readShop(send)).toEqual({
    name: "Store",
    timeZone: "Asia/Bangkok",
    apiVersion: "2026-10",
    scopes: ["read_products"],
  });
});

test("stock is read with the time the webhook also reports", async () => {
  const { send } = answerWith({
    inventoryItem: {
      inventoryLevel: {
        updatedAt: "2026-12-27T11:52:20Z",
        quantities: [{ quantity: -3 }],
      },
    },
  });

  expect(await readStockAtLocation(send, position)).toEqual({
    available: -3,
    updatedAt: new Date("2026-12-27T11:52:20Z"),
  });
});

test.each([
  { inventoryItem: null },
  { inventoryItem: { inventoryLevel: null } },
])("%j means there is no number", async (data) => {
  expect(await readStockAtLocation(answerWith(data).send, position)).toBeNull();
});

test("deleted items are left out of the list", async () => {
  const { send } = answerWith({ nodes: [null] });
  expect(await readStockOfItems(send, [position.inventoryItemId])).toEqual([]);
});

test("a SKU search is escaped and only exact matches are kept", async () => {
  const variant = (sku: string) => ({
    sku,
    title: "S",
    product: { title: "Tee" },
    inventoryItem: {
      id: `gid://shopify/InventoryItem/${sku.length}`,
      tracked: true,
      duplicateSkuCount: 0,
    },
  });
  const { calls, send } = answerWith({
    productVariants: {
      pageInfo: { hasNextPage: false },
      nodes: [variant("O'NE"), variant("o'ne"), variant("O'NE-2")],
    },
  });

  const found = await findVariantsBySku(send, "O'NE");

  expect(found.map((match) => match.sku)).toEqual(["O'NE"]);
  expect(JSON.parse(calls[0]?.body ?? "").variables.query).toBe(
    String.raw`sku:'O\'NE'`,
  );
});

test("a SKU search with more matches than one page is refused", async () => {
  const { send } = answerWith({
    productVariants: { pageInfo: { hasNextPage: true }, nodes: [] },
  });
  await expect(findVariantsBySku(send, "A")).rejects.toThrow("Too many");
});
