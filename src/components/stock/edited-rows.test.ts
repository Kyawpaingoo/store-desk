import { expect, test } from "vitest";
import { filterAndSort } from "./edited-rows";
import type { ListedRow } from "./stock-row";
import type { StockView } from "./stock-view";

const row = (variantId: string, change: Partial<ListedRow>): ListedRow => ({
  variantId,
  sku: "",
  productTitle: "Shirt",
  variantTitle: "M",
  tracked: true,
  available: 0,
  lastSyncedAt: null,
  ...change,
});

const rows = [
  row("a", {
    sku: "B-2",
    available: 5,
    lastSyncedAt: "2026-12-02T00:00:00.000Z",
  }),
  row("b", { sku: "A-1", available: null, productTitle: "Linen vest" }),
  row("c", {
    sku: "C-3",
    available: -1,
    lastSyncedAt: "2026-12-01T00:00:00.000Z",
  }),
  row("d", { sku: "D-4", available: 7, tracked: false }),
];

const ids = (view: Partial<StockView>) =>
  filterAndSort(rows, {
    location: "l1",
    search: "",
    sort: "sku",
    direction: "asc",
    ...view,
  })
    .map(({ variantId }) => variantId)
    .join("");

test("sorts like the server, with rows without a number last", () => {
  expect(ids({})).toBe("bacd");
  expect(ids({ direction: "desc" })).toBe("dcab");
  expect(ids({ sort: "available" })).toBe("cabd");
  expect(ids({ sort: "available", direction: "desc" })).toBe("acdb");
  expect(ids({ sort: "lastSynced" })).toBe("cabd");
  expect(ids({ sort: "product" })).toBe("bacd");
});

test("search and quantity narrow the rows", () => {
  expect(ids({ search: "LINEN" })).toBe("b");
  expect(ids({ search: "c-3" })).toBe("c");
  expect(ids({ maxQuantity: 5 })).toBe("ac");
});
