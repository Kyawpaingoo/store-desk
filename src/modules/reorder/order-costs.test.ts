import * as fc from "fast-check";
import { describe, expect, test } from "vitest";
import { MAX_MONEY_MINOR } from "./money";
import { calculateOrderCosts, lineTotal, shareFreight } from "./order-costs";

const ZERO = BigInt(0);
const amounts = (...values: number[]) => values.map(BigInt);
const sum = (values: bigint[]) => values.reduce((total, value) => total + value, ZERO);

test("the worked example matches to the cent", () => {
  expect(
    calculateOrderCosts({
      lines: [{ quantity: 120, unitCostMinor: BigInt(435) }],
      freightMinor: BigInt(6000),
      dutyRate: "0.05",
    }),
  ).toEqual({
    lines: [
      {
        lineTotalMinor: BigInt(52200),
        freightShareMinor: BigInt(6000),
        dutyMinor: BigInt(2610),
      },
    ],
    subtotalMinor: BigInt(52200),
    freightMinor: BigInt(6000),
    dutyMinor: BigInt(2610),
    totalMinor: BigInt(60810),
  });
});

describe("shareFreight", () => {
  test.each([
    ["three equal lines", [500, 500, 500], 1000, [334, 333, 333]],
    ["two leftover cents go to the earlier lines", [1, 1, 1], 5, [2, 2, 1]],
    ["the largest remainder wins over an earlier line", [100, 200], 100, [33, 67]],
    ["a line worth 0 pays nothing", [0, 100, 100], 101, [0, 51, 50]],
    ["lines that are all worth 0 share equally", [0, 0, 0], 1000, [334, 333, 333]],
    ["no freight", [100, 200], 0, [0, 0]],
    ["no lines", [], 1000, []],
  ])("%s", (_name, totals, freight, shares) => {
    expect(shareFreight(amounts(...totals), BigInt(freight))).toEqual(amounts(...shares));
  });

  test("a negative amount is refused", () => {
    expect(() => shareFreight(amounts(100), BigInt(-1))).toThrow(RangeError);
    expect(() => shareFreight(amounts(-100, 200), BigInt(1))).toThrow(RangeError);
  });

  const lineTotals = fc.array(
    fc.oneof(
      fc.bigInt(ZERO, BigInt(5)),
      fc.bigInt(ZERO, MAX_MONEY_MINOR * BigInt(1_000_000)),
    ),
    { minLength: 1, maxLength: 50 },
  );
  const freight = fc.oneof(fc.bigInt(ZERO, BigInt(100)), fc.bigInt(ZERO, MAX_MONEY_MINOR));

  test("the shares always add up to the freight", async () => {
    await fc.assert(
      fc.property(lineTotals, freight, (totals, freightMinor) => {
        expect(sum(shareFreight(totals, freightMinor))).toBe(freightMinor);
      }),
      { numRuns: 1000 },
    );
  });

  test("each share is less than one cent from the exact share", async () => {
    await fc.assert(
      fc.property(lineTotals, freight, (totals, freightMinor) => {
        const value = sum(totals);
        fc.pre(value > ZERO);
        shareFreight(totals, freightMinor).forEach((share, index) => {
          const difference = share * value - freightMinor * totals[index];
          expect(difference < value && difference > -value).toBe(true);
        });
      }),
    );
  });
});

describe("calculateOrderCosts", () => {
  test("duty is rounded on each line, not on the sum", () => {
    const line = { quantity: 1, unitCostMinor: BigInt(10) };
    const costs = calculateOrderCosts({
      lines: [line, line],
      freightMinor: ZERO,
      dutyRate: "0.05",
    });
    expect(costs.lines.map((each) => each.dutyMinor)).toEqual(amounts(1, 1));
    expect(costs.dutyMinor).toBe(BigInt(2));
  });

  test("an order without lines still costs its freight", () => {
    expect(
      calculateOrderCosts({ lines: [], freightMinor: BigInt(500), dutyRate: "0.05" }),
    ).toEqual({
      lines: [],
      subtotalMinor: ZERO,
      freightMinor: BigInt(500),
      dutyMinor: ZERO,
      totalMinor: BigInt(500),
    });
  });

  test("the lines add up to the total", async () => {
    const line = fc.record({
      quantity: fc.integer({ min: 0, max: 1_000_000 }),
      unitCostMinor: fc.bigInt(ZERO, MAX_MONEY_MINOR),
    });
    await fc.assert(
      fc.property(
        fc.array(line, { minLength: 1, maxLength: 30 }),
        fc.bigInt(ZERO, MAX_MONEY_MINOR),
        fc.constantFrom("0", "0.05", "0.123456", "1"),
        (lines, freightMinor, dutyRate) => {
          const costs = calculateOrderCosts({ lines, freightMinor, dutyRate });
          const perLine = costs.lines.map(
            (each) => each.lineTotalMinor + each.freightShareMinor + each.dutyMinor,
          );
          expect(sum(perLine)).toBe(costs.totalMinor);
        },
      ),
    );
  });
});

test.each([-1, 1.5, Number.NaN])("a quantity of %d is refused", (quantity) => {
  expect(() => lineTotal(quantity, BigInt(100))).toThrow(RangeError);
});
