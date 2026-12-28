import { expect, test } from "vitest";
import { calculateReorder } from "@/modules/reorder";
import type { ReorderRow } from "@/modules/purchasing/reorder-row";
import {
  arrangeRows,
  listSuppliers,
  openOrderText,
  planOrders,
  suggestionText,
  toListRow,
  type ReorderView,
} from "./reorder-list";

const MILL = { id: "mill", name: "Mill", currency: "USD" } as const;
const LOOM = { id: "loom", name: "Loom", currency: "THB" } as const;

function reorderRow(
  sku: string,
  sold: number,
  supplier: ReorderRow["supplier"] = MILL,
  safetyStock = 0,
): ReorderRow {
  return {
    variant: { id: sku, sku, productTitle: `Shirt ${sku}`, variantTitle: "S" },
    available: 0,
    onOrder: 0,
    supplier,
    unitCost: supplier && "4.35",
    openOrders: [],
    calculation: calculateReorder({
      unitsSold28Days: sold,
      safetyStock,
      coverDays: 30,
      available: 0,
      onOrder: 0,
      hasSupplier: supplier !== null,
      leadTimeDays: supplier && 14,
      cartonSize: supplier && 24,
      minimumOrder: 0,
    }),
  };
}

const rows = [
  reorderRow("A", 0),
  reorderRow("B", 84),
  reorderRow("C", 0, null),
  reorderRow("D", 28, LOOM),
].map((row) => toListRow(row, true));

const view: ReorderView = {
  search: "",
  show: "all",
  supplierId: "",
  sort: "sku",
  direction: "asc",
};
const skus = (change: Partial<ReorderView>) =>
  arrangeRows(rows, { ...view, ...change }).map(({ sku }) => sku);

test("rows are filtered by suggestion, setup, supplier and text", () => {
  expect(skus({ show: "suggested" })).toEqual(["B", "D"]);
  expect(skus({ show: "setup" })).toEqual(["C"]);
  expect(skus({ supplierId: "loom" })).toEqual(["D"]);
  expect(skus({ search: " shirt a" })).toEqual(["A"]);
});

test("unknown values come last in both directions", () => {
  expect(skus({ sort: "sold", direction: "desc" })).toEqual(["B", "D", "A", "C"]);
  expect(skus({ sort: "sold", direction: "asc" })).toEqual(["A", "D", "B", "C"]);
});

test("suppliers are listed once, by name", () => {
  expect(listSuppliers(rows).map(({ name }) => name)).toEqual(["Loom", "Mill"]);
});

test("without sales no figure based on them is shown", () => {
  const [noSafety, safety] = [
    toListRow(reorderRow("A", 0), false),
    toListRow(reorderRow("B", 0, MILL, 10), false),
  ];

  expect(noSafety).toMatchObject({
    sold: null,
    reorderPoint: null,
    targetStock: null,
    suggested: null,
  });
  expect(suggestionText(noSafety)).toBe("Unknown");
  expect(suggestionText(safety)).toBe("24 or more");
});

test("a plan has one order for each supplier and leaves out rows without setup", () => {
  const typed = new Map([["A", "1,000"]]);
  const plan = planOrders(rows, new Set(["A", "B", "C", "D"]), typed);

  expect(plan.lines).toEqual([
    { variantId: "A", supplierId: "mill", quantity: 1000 },
    { variantId: "B", supplierId: "mill", quantity: 144 },
    { variantId: "D", supplierId: "loom", quantity: 48 },
  ]);
  expect(plan.orders).toEqual([
    { supplierId: "loom", supplierName: "Loom", lineCount: 1 },
    { supplierId: "mill", supplierName: "Mill", lineCount: 2 },
  ]);
  expect(plan.invalid).toEqual([]);
});

test("ordered items that are already on an open order are named", () => {
  const openOrders: ReorderRow["openOrders"] = [
    { id: "order", number: "PO-0003", status: "submitted", quantity: 1200 },
  ];
  const [a, b, c] = ["A", "B", "C"].map((sku) => reorderRow(sku, 84));
  const list = [{ ...a, openOrders }, b, { ...c, openOrders }].map((row) =>
    toListRow(row, true),
  );

  const plan = planOrders(list, new Set(["A", "B"]), new Map());

  expect(plan.lines).toHaveLength(2);
  expect(plan.alreadyOrdered.map(({ sku }) => sku)).toEqual(["A"]);
  expect(openOrderText(openOrders[0])).toBe("On submitted PO-0003 (1,200)");
});

test.each(["", "0", "1.5", "two"])("%j cannot be ordered", (text) => {
  const plan = planOrders(rows, new Set(["B"]), new Map([["B", text]]));

  expect(plan.lines).toEqual([]);
  expect(plan.invalid.map(({ sku }) => sku)).toEqual(["B"]);
});
