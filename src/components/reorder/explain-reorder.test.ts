import { expect, test } from "vitest";
import {
  calculateReorder,
  type ReorderCalculated,
  type ReorderInput,
} from "@/modules/reorder";
import { explainReorder } from "./explain-reorder";

function steps(change: Partial<ReorderInput>) {
  const calculation = calculateReorder({
    unitsSold28Days: 84,
    safetyStock: 10,
    coverDays: 30,
    available: 30,
    onOrder: 0,
    hasSupplier: true,
    leadTimeDays: 14,
    cartonSize: 24,
    minimumOrder: 100,
    ...change,
  }) as ReorderCalculated;
  return explainReorder(calculation).map(
    ({ label, formula, result }) => `${label}: ${formula} -> ${result}`,
  );
}

test("the worked example, step by step", () => {
  expect(steps({})).toEqual([
    "Daily sales: 84 sold / 28 days -> 3",
    "Reorder point: 3 a day × 14 days lead time + 10 safety stock = 52, rounded up -> 52",
    "Target stock: 3 a day × (14 days lead time + 30 days of cover) + 10 safety stock = 142, rounded up -> 142",
    "Stock position: 30 available + 0 on order -> 30",
    "Is it time to order?: The position 30 is not above the reorder point 52 -> Yes",
    "Needed: 142 target stock − 30 position, but not below 0 -> 112",
    "At least the minimum order: The larger of 112 needed and 100 minimum order -> 112",
    "Full cartons: 112 / 24 in a carton, rounded up -> 5",
    "Suggested: 5 cartons × 24 -> 120",
  ]);
});

test("above the reorder point the explanation stops early", () => {
  const lines = steps({ available: 53 });

  expect(lines).toHaveLength(6);
  expect(lines[4]).toContain("is above the reorder point 52 -> No");
  expect(lines[5]).toBe("Suggested: null -> 0");
});

test("nothing is needed when the target is already reached", () => {
  const lines = steps({ unitsSold28Days: 0, safetyStock: 5, available: 5 });

  expect(lines.slice(-2)).toEqual([
    "Needed: 5 target stock − 5 position, but not below 0 -> 0",
    "Suggested: null -> 0",
  ]);
});

test("a decimal that was cut is called about", () => {
  expect(steps({ unitsSold28Days: 10 })[0]).toBe(
    "Daily sales: 10 sold / 28 days -> about 0.3571428571",
  );
});
