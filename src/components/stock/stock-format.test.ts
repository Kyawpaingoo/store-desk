import { describe, expect, test } from "vitest";
import {
  formatAvailable,
  formatDifference,
  formatVariant,
  stockStatus,
} from "./stock-format";

describe("stockStatus", () => {
  test.each([
    [true, 1, "inStock"],
    [true, 0, "outOfStock"],
    [true, -4, "outOfStock"],
    [true, null, "notStocked"],
    [false, 12, "notTracked"],
    [false, null, "notTracked"],
  ])("tracked %s with %s available is %s", (tracked, available, expected) => {
    expect(stockStatus({ tracked, available })).toBe(expected);
  });
});

test("the difference always has a sign", () => {
  expect(formatDifference(1200)).toBe("+1,200");
  expect(formatDifference(-3)).toBe("\u22123");
});

test("a product without options has no variant name", () => {
  expect(formatVariant({ variantTitle: "Default Title" })).toBeNull();
  expect(formatVariant({ variantTitle: "M / Olive" })).toBe("M / Olive");
});

describe("formatAvailable", () => {
  test.each([
    [true, 1_000_000, "1,000,000"],
    [true, 0, "0"],
    [true, -4, "-4"],
    [true, null, null],
    [false, 12, null],
  ])(
    "tracked %s with %s available gives %s",
    (tracked, available, expected) => {
      expect(formatAvailable({ tracked, available })).toBe(expected);
    },
  );
});
