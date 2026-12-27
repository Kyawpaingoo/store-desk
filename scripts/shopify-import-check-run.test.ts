import { expect, test } from "vitest";
import { FakeShopify } from "../tests/support/fake-shopify";
import { runImportCheck } from "./shopify-import-check-run";

const RUN = "5b0f0a52-3f0a-4c53-9d3f-6a3b8f1f0c11";

function check(client: FakeShopify) {
  const lines: string[] = [];
  const waits: number[] = [];
  const result = runImportCheck({
    client,
    runId: RUN,
    wait: async (ms) => waits.push(ms),
    print: (line) => lines.push(line),
  });
  return { lines, waits, result };
}

test("the counts are printed after a slow query", async () => {
  const shopify = new FakeShopify();
  shopify.addLocations(
    { id: "gid://shopify/Location/1", name: "Warehouse", active: true },
    { id: "gid://shopify/Location/2", name: "Old shop", active: false },
  );
  shopify.fillCatalog(400);
  const extra = (number: number, sku: string, tracked: boolean) => ({
    variantId: `gid://shopify/ProductVariant/${number}`,
    inventoryItemId: `gid://shopify/InventoryItem/${number}`,
    productId: "gid://shopify/Product/900",
    sku,
    productTitle: "Extra",
    variantTitle: "Default Title",
    tracked,
  });
  shopify.addVariants(
    extra(901, "", false),
    extra(902, "", true),
    extra(903, "SKU-1", true),
  );
  shopify.planNextImport({ runningReads: 5 });

  const { lines, waits, result } = check(shopify);
  await result;

  expect(waits).toEqual([1000, 2000, 4000, 8000, 10_000]);
  expect(lines).toEqual([
    expect.stringMatching(/^Rows: 1203 in 3 chunks, \d+ bytes$/),
    "Variants: 403 (402 tracked, 1 not tracked)",
    "Empty SKUs: 2",
    "Duplicate SKUs: 1 (SKU-1)",
    "Warehouse: 400 stock levels",
    "Old shop (inactive): 400 stock levels",
    "Stock levels at an unlisted location: 0",
  ]);
});

test("a refused start and a failed query are errors", async () => {
  const shopify = new FakeShopify();
  shopify.failNextStart("access_denied");
  await expect(check(shopify).result).rejects.toThrow("switched off");

  shopify.planNextImport({ end: { failed: "TIMEOUT" } });
  await expect(check(shopify).result).rejects.toThrow("TIMEOUT");
});
