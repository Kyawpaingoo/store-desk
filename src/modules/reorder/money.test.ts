import * as fc from "fast-check";
import { describe, expect, test } from "vitest";
import { formatMoney, MAX_MONEY_MINOR, parseMoney } from "./money";

describe("parseMoney", () => {
  test.each([
    ["0", 0],
    ["4.35", 435],
    ["4.3", 430],
    ["4", 400],
    ["4.", 400],
    [".5", 50],
    [" 007.10 ", 710],
    ["10000000.00", 1_000_000_000],
  ])("%j is %i minor units", (text, minor) => {
    expect(parseMoney(text)).toEqual({ ok: true, minor: BigInt(minor) });
  });

  test.each([
    ["", "empty"],
    ["  ", "empty"],
    ["abc", "not_a_number"],
    [".", "not_a_number"],
    ["1e3", "not_a_number"],
    ["0x10", "not_a_number"],
    ["1,250", "not_a_number"],
    ["$4", "not_a_number"],
    ["1.2.3", "not_a_number"],
    ["Infinity", "not_a_number"],
    ["-1", "negative"],
    ["4.355", "too_many_decimals"],
    ["10000000.01", "too_large"],
    ["9".repeat(400), "too_large"],
  ])("%j is refused as %s", (text, reason) => {
    expect(parseMoney(text)).toEqual({ ok: false, reason });
  });
});

test.each([
  [0, "0.00"],
  [5, "0.05"],
  [-5, "-0.05"],
  [60810, "608.10"],
  [2135854, "21358.54"],
])("%i minor units are %s", (minor, text) => {
  expect(formatMoney(BigInt(minor))).toBe(text);
});

test("formatted money parses to the same amount", async () => {
  await fc.assert(
    fc.property(fc.bigInt(BigInt(0), MAX_MONEY_MINOR), (minor) => {
      expect(parseMoney(formatMoney(minor))).toEqual({ ok: true, minor });
    }),
  );
});

test("a number beyond safe integers keeps every digit", () => {
  expect(formatMoney(BigInt("9223372036854775807"))).toBe("92233720368547758.07");
});
