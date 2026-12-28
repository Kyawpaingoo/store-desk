import * as fc from "fast-check";
import { describe, expect, test } from "vitest";
import { applyRate, convertTotal, fractionToPercent, percentToFraction } from "./rates";

describe("percentToFraction", () => {
  test.each([
    ["5", "0.05"],
    ["0", "0"],
    ["7.5", "0.075"],
    ["0.0001", "0.000001"],
    ["100", "1"],
  ])("%s percent is %s", (percent, fraction) => {
    expect(percentToFraction(percent)).toEqual({ ok: true, fraction });
    expect(fractionToPercent(fraction)).toBe(percent);
  });

  test.each([
    ["", "empty"],
    ["5%", "not_a_number"],
    ["-5", "negative"],
    ["1.00001", "too_many_decimals"],
    ["100.0001", "too_large"],
  ])("%j is refused as %s", (percent, reason) => {
    expect(percentToFraction(percent)).toEqual({ ok: false, reason });
  });
});

test("a fraction with the zeros of the database column is accepted", () => {
  expect(fractionToPercent("0.050000")).toBe("5");
});

describe("applyRate", () => {
  test.each([
    [10, "0.05", 1],
    [9, "0.05", 0],
    [30, "0.05", 2],
    [52200, "0.05", 2610],
    [100, "0", 0],
  ])("%i at %s rounds half up to %i", (minor, rate, result) => {
    expect(applyRate(BigInt(minor), rate)).toBe(BigInt(result));
  });

  test("equals exact whole-number arithmetic", async () => {
    await fc.assert(
      fc.property(
        fc.bigInt(BigInt(0), BigInt("9223372036854775807")),
        fc.integer({ min: 0, max: 9_999_999 }),
        (minor, millionths) => {
          const digits = String(millionths).padStart(7, "0");
          const rate = `${digits.slice(0, 1)}.${digits.slice(1)}`;
          const expected =
            (minor * BigInt(millionths) + BigInt(500_000)) / BigInt(1_000_000);
          expect(applyRate(minor, rate)).toBe(expected);
        },
      ),
    );
  });

  test.each(["", "-0.05", "1e3", "NaN", "0x1", "5%"])("the rate %j is refused", (rate) => {
    expect(() => applyRate(BigInt(100), rate)).toThrow(RangeError);
  });

  test("a negative amount is refused", () => {
    expect(() => applyRate(BigInt(-1), "0.05")).toThrow(RangeError);
  });
});

describe("convertTotal", () => {
  test.each([
    ["35.1234", 2135854],
    ["0.7512", 45680],
    ["35.12340000", 2135854],
  ])("converts the worked example at %s", (rate, result) => {
    expect(convertTotal(BigInt(60810), rate)).toBe(BigInt(result));
  });

  test("a rate of 0 is refused", () => {
    expect(() => convertTotal(BigInt(100), "0.00000000")).toThrow(RangeError);
  });
});
