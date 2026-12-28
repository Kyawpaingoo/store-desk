import * as fc from "fast-check";
import { describe, expect, test } from "vitest";
import {
  calculateReorder,
  MAX_REORDER_DAYS,
  MAX_REORDER_SETTING,
  type ReorderInput,
} from "./calculate-reorder";
import { reorderResultSchema, type ReorderCalculated } from "./reorder-result";

const base: ReorderInput = {
  unitsSold28Days: 84,
  safetyStock: 10,
  coverDays: 30,
  available: 30,
  onOrder: 0,
  hasSupplier: true,
  leadTimeDays: 14,
  cartonSize: 24,
  minimumOrder: 100,
};

function calculated(changes: Partial<ReorderInput>): ReorderCalculated {
  const result = calculateReorder({ ...base, ...changes });
  if (result.status !== "calculated") throw new Error("Expected a calculated result.");
  return result;
}

describe("the table in spec 6.3", () => {
  test.each([
    [84, 10, 30, 24, 100, 52, 142, 120],
    [84, 10, 52, 24, 100, 52, 142, 120],
    [84, 10, 53, 24, 100, 52, 142, 0],
    [10, 0, 3, 12, 50, 5, 16, 60],
    [0, 10, 5, 6, 0, 10, 10, 6],
    [84, 10, -4, 24, 100, 52, 142, 168],
  ])(
    "sold %i, safety %i, position %i, carton %i, minimum %i",
    (sold, safetyStock, available, cartonSize, minimumOrder, reorderPoint, targetStock, suggested) => {
      expect(
        calculated({ unitsSold28Days: sold, safetyStock, available, cartonSize, minimumOrder }),
      ).toMatchObject({ reorderPoint, targetStock, stockPosition: available, suggested });
    },
  );
});

describe("the steps", () => {
  test("an order shows every step", () => {
    expect(calculateReorder({ ...base, unitsSold28Days: 10, available: 1, onOrder: 2 })).toEqual({
      status: "calculated",
      inputs: {
        unitsSold28Days: 10,
        safetyStock: 10,
        coverDays: 30,
        available: 1,
        onOrder: 2,
        leadTimeDays: 14,
        cartonSize: 24,
        minimumOrder: 100,
      },
      dailySales: "0.3571428571",
      reorderPointUnrounded: "15",
      targetStockUnrounded: "25.7142857142",
      reorderPoint: 15,
      targetStock: 26,
      stockPosition: 3,
      outcome: "order",
      needed: 23,
      quantityBeforeCartons: 100,
      cartons: 5,
      suggested: 120,
    });
  });

  test("the formula stops above the reorder point", () => {
    expect(calculated({ available: 53 })).toMatchObject({
      outcome: "above_reorder_point",
      needed: null,
      quantityBeforeCartons: null,
      cartons: null,
      suggested: 0,
    });
  });

  test("the minimum order does not apply when nothing is needed", () => {
    expect(calculated({ coverDays: 0, available: 52 })).toMatchObject({
      outcome: "nothing_needed",
      needed: 0,
      cartons: null,
      suggested: 0,
    });
  });

  test("stock on order counts towards the position", () => {
    expect(calculated({ available: 30, onOrder: 23 }).suggested).toBe(0);
  });

  test("28 units and a 14 day lead time give exactly 14", () => {
    expect(calculated({ unitsSold28Days: 28, safetyStock: 0 }).reorderPoint).toBe(14);
  });
});

describe("setup needed", () => {
  test.each([
    [{ hasSupplier: false }, ["supplier"]],
    [{ leadTimeDays: null }, ["lead_time"]],
    [{ cartonSize: null }, ["carton_size"]],
    [
      { hasSupplier: false, leadTimeDays: null, cartonSize: null },
      ["supplier", "lead_time", "carton_size"],
    ],
  ])("%j", (changes, missing) => {
    const result = calculateReorder({ ...base, ...changes });
    expect(result).toEqual({ status: "setup_needed", missing });
    expect(reorderResultSchema.parse(result)).toEqual(result);
  });

  test("a lead time of 0 days is not missing", () => {
    expect(calculated({ leadTimeDays: 0 }).reorderPoint).toBe(10);
  });
});

test.each([
  { unitsSold28Days: -1 },
  { safetyStock: 1.5 },
  { coverDays: MAX_REORDER_DAYS + 1 },
  { available: Number.NaN },
  { onOrder: -1 },
  { leadTimeDays: -1 },
  { cartonSize: 0 },
  { minimumOrder: MAX_REORDER_SETTING + 1 },
])("%j is refused", (changes) => {
  expect(() => calculateReorder({ ...base, ...changes })).toThrow(RangeError);
});

function ceilDivide(value: bigint, divisor: bigint): bigint {
  return (value + divisor - BigInt(1)) / divisor;
}

const setting = fc.integer({ min: 0, max: MAX_REORDER_SETTING });
const days = fc.integer({ min: 0, max: MAX_REORDER_DAYS });
const smallCount = fc.integer({ min: 0, max: 500 });
const largeCount = fc.integer({ min: 0, max: 1_000_000_000_000 });

const anyInput = fc.record({
  unitsSold28Days: fc.oneof(smallCount, largeCount),
  safetyStock: fc.oneof(smallCount, setting),
  coverDays: fc.oneof(fc.integer({ min: 0, max: 60 }), days),
  available: fc.oneof(
    fc.integer({ min: -100, max: 500 }),
    fc.integer({ min: -1_000_000_000_000, max: 1_000_000_000_000 }),
  ),
  onOrder: fc.oneof(smallCount, largeCount),
  hasSupplier: fc.constant(true),
  leadTimeDays: fc.oneof(fc.integer({ min: 0, max: 60 }), days),
  cartonSize: fc.integer({ min: 1, max: MAX_REORDER_SETTING }),
  minimumOrder: setting,
});

describe("for any input", () => {
  test("the result equals exact whole-number arithmetic", async () => {
    await fc.assert(
      fc.property(anyInput, (input) => {
        const result = calculated(input);
        const sold = BigInt(input.unitsSold28Days);
        const month = BigInt(28);
        const safety = BigInt(input.safetyStock) * month;
        const leadTime = BigInt(input.leadTimeDays);
        const carton = BigInt(input.cartonSize);

        const reorderPoint = ceilDivide(sold * leadTime + safety, month);
        const target = ceilDivide(sold * (leadTime + BigInt(input.coverDays)) + safety, month);
        const position = BigInt(input.available) + BigInt(input.onOrder);
        const needed = target - position;
        const minimum = BigInt(input.minimumOrder);
        const suggested =
          position > reorderPoint || needed <= BigInt(0)
            ? BigInt(0)
            : ceilDivide(needed > minimum ? needed : minimum, carton) * carton;

        expect(BigInt(result.reorderPoint)).toBe(reorderPoint);
        expect(BigInt(result.targetStock)).toBe(target);
        expect(BigInt(result.stockPosition)).toBe(position);
        expect(BigInt(result.suggested)).toBe(suggested);
      }),
      { numRuns: 2000 },
    );
  });

  test("whole results are never rounded up", async () => {
    await fc.assert(
      fc.property(smallCount, days, (perDay, leadTimeDays) => {
        const result = calculated({
          unitsSold28Days: perDay * 28,
          safetyStock: 0,
          leadTimeDays,
        });
        expect(result.reorderPoint).toBe(perDay * leadTimeDays);
      }),
    );
  });

  test("the result survives JSON and matches the schema", async () => {
    await fc.assert(
      fc.property(anyInput, (input) => {
        const result = calculateReorder(input);
        expect(reorderResultSchema.parse(JSON.parse(JSON.stringify(result)))).toEqual(result);
      }),
    );
  });
});
