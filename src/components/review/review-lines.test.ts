import { expect, test } from "vitest";
import type { StockEdit } from "@/components/stock/stock-edits";
import {
  linesToSave,
  needsAttention,
  reviewLines,
  toStockSave,
} from "./review-lines";

const edit = (
  variantId: string,
  change: Partial<StockEdit> = {},
): StockEdit => ({
  locationId: "l1",
  row: {
    variantId,
    sku: variantId,
    productTitle: "Shirt",
    variantTitle: "M",
    tracked: true,
    available: 10,
    lastSyncedAt: null,
  },
  fromQuantity: 10,
  toQuantity: 7,
  locationGone: false,
  ...change,
});
const locations = [{ id: "l1", name: "Main warehouse" }];
const deleted = edit("b");
deleted.row.deleted = true;

const lines = reviewLines(
  new Map([
    ["1", edit("a")],
    ["2", deleted],
    ["3", edit("c", { fromQuantity: 9 })],
    ["4", edit("d", { locationId: "closed" })],
  ]),
  locations,
);

test("each line has its place, its difference and its problem", () => {
  expect(
    lines.map((line) => [
      line.locationName,
      line.difference,
      line.problem,
      line.isChanged,
    ]),
  ).toEqual([
    ["Main warehouse", -3, null, false],
    ["Main warehouse", -3, "deleted", false],
    ["Main warehouse", -2, null, true],
    ["Unknown location", -3, "locationGone", false],
  ]);
  expect(lines.filter(needsAttention)).toHaveLength(3);
});

test("a save holds only lines without a problem", () => {
  const save = toStockSave(linesToSave(lines), "  Monthly count ");
  expect(save.note).toBe("Monthly count");
  expect(save.lines).toEqual([
    { variantId: "a", locationId: "l1", fromQuantity: 10, toQuantity: 7 },
    { variantId: "c", locationId: "l1", fromQuantity: 9, toQuantity: 7 },
  ]);
  expect(toStockSave(lines, "  ").note).toBeNull();
});

test("a save holds at most 200 lines", () => {
  expect(linesToSave(Array.from({ length: 230 }, () => lines[0]))).toHaveLength(
    200,
  );
});
