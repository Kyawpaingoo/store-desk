import { expect, test } from "vitest";
import type { PurchaseOrderDetails } from "@/modules/purchasing/purchase-order";
import { calculateReorder, type ReorderCalculated } from "@/modules/reorder";
import {
  newestOrder,
  NO_EDITS,
  readDraft,
  savedAmounts,
  type OrderEdits,
} from "./order-draft";

const suggestion = calculateReorder({
  unitsSold28Days: 84,
  safetyStock: 10,
  coverDays: 30,
  available: 30,
  onOrder: 0,
  hasSupplier: true,
  leadTimeDays: 14,
  cartonSize: 24,
  minimumOrder: 100,
}) as ReorderCalculated;

const A = "a0000000-0000-4000-8000-000000000001";
const B = "b0000000-0000-4000-8000-000000000002";

function line(id: string, quantity: number, unitCost: string, lineTotal: string) {
  return {
    id,
    variant: { id, sku: id, productTitle: "Shirt", variantTitle: "S" },
    quantity,
    unitCost,
    lineTotal,
    freightShare: "0.00",
    duty: "0.00",
    suggestion,
  };
}

// The worked example of the spec, before its freight and duty are entered.
const order: PurchaseOrderDetails = {
  id: "order",
  number: "PO-0001",
  supplierId: "mill",
  supplierName: "Mill",
  status: "draft",
  currency: "USD",
  version: 3,
  createdBy: "Sam",
  createdById: "sam",
  createdAt: "2026-12-28T00:00:00.000Z",
  submittedAt: null,
  lineCount: 1,
  subtotal: "522.00",
  freight: "0.00",
  dutyPercent: "0",
  duty: "0.00",
  total: "522.00",
  lines: [line(A, 120, "4.35", "522.00")],
  converted: [
    { currency: "GBP", rate: "0.7512", amount: "392.13" },
    { currency: "THB", rate: null, amount: null },
  ],
};
const twoLines = {
  ...order,
  lines: [...order.lines, line(B, 1, "1.00", "1.00")],
};

const draft = (change: Partial<OrderEdits>, base = order) =>
  readDraft(base, { ...NO_EDITS, ...change });

test("without edits the preview equals the saved order", () => {
  expect(draft({}).hasEdits).toBe(false);
  expect(draft({}).amounts).toEqual(savedAmounts(order));
});

test("the worked example with freight and duty", () => {
  const { hasEdits, amounts } = draft({ freight: "60", dutyPercent: "5" });

  expect(hasEdits).toBe(true);
  expect(amounts).toMatchObject({
    subtotal: "522.00",
    freight: "60.00",
    duty: "26.10",
    total: "608.10",
    lines: { [A]: { freightShare: "60.00", duty: "26.10" } },
    converted: [
      { currency: "GBP", amount: "456.80" },
      { currency: "THB", amount: null },
    ],
  });
});

test("a removed line is left out of the request and of the amounts", () => {
  const { body, amounts, hasEdits } = draft({ removed: [A] }, twoLines);

  expect(hasEdits).toBe(true);
  expect(body).toMatchObject({ version: 3, lines: [{ id: B, quantity: 1 }] });
  expect(amounts?.total).toBe("1.00");
});

test("a wrong value has a message at its own field and stops the preview", () => {
  const { errors, lineErrors, amounts } = draft(
    { freight: "1,5", quantities: { [B]: "0" } },
    twoLines,
  );

  expect(errors.freight).toContain("without a comma");
  expect(Object.keys(lineErrors)).toEqual([B]);
  expect(amounts).toBeNull();
});

test("typed values stay when the order changes underneath", () => {
  const newer = { ...twoLines, version: 4, dutyPercent: "7" };
  const { body } = draft({ freight: "60", quantities: { [A]: "24" } }, newer);

  expect(body).toEqual({
    version: 4,
    freight: "60",
    dutyPercent: "7",
    lines: [
      { id: A, quantity: 24 },
      { id: B, quantity: 1 },
    ],
  });
});

test("the order with the highest version is shown", () => {
  const newer = { ...order, version: 4 };

  expect(newestOrder(order, null)).toBe(order);
  expect(newestOrder(order, newer)).toBe(newer);
  expect(newestOrder(newer, order)).toBe(newer);
});
